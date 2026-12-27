from threading import Lock
from collections import OrderedDict
from time import monotonic
from typing import Annotated

from fastapi import APIRouter, Header
from pydantic import BaseModel, Field

from app.models.domain import TerminalState
from app.simulation.engine import TerminalSimulation
from app.simulation.incident import (
    create_incident_simulation,
    recovery_options,
)

router = APIRouter(
    prefix="/api/simulation",
    tags=["Simulation"],
)

lock = Lock()

SESSION_TTL_SECONDS = 7200
MAX_SESSIONS = 64

SessionId = Annotated[
    str,
    Header(
        alias="X-Simulation-Session",
        min_length=1,
        max_length=80,
        pattern=r"^[a-zA-Z0-9_-]+$",
    ),
]

sessions: OrderedDict[
    str, tuple[float, TerminalSimulation]
] = OrderedDict()


def cleanup_sessions():
    now = monotonic()

    expired = [
        key for key, (last_access, _) in sessions.items()
        if now - last_access > SESSION_TTL_SECONDS
    ]

    for key in expired:
        sessions.pop(key, None)


def replace_session(session_id: str):
    cleanup_sessions()

    engine = create_incident_simulation()

    sessions[session_id] = (monotonic(), engine)
    sessions.move_to_end(session_id)

    while len(sessions) > MAX_SESSIONS:
        sessions.popitem(last=False)

    return engine


def get_session(session_id: str):
    cleanup_sessions()

    entry = sessions.get(session_id)

    if entry is None:
        return replace_session(session_id)

    _, engine = entry

    sessions[session_id] = (monotonic(), engine)
    sessions.move_to_end(session_id)

    return engine



class AdvanceRequest(BaseModel):
    seconds: int = Field(
        default=30,
        ge=30,
        le=3600,
        multiple_of=30,
    )


@router.get("/state", response_model=TerminalState)
def get_state(session_id: SessionId = "default"):
    with lock:
        simulation = get_session(session_id)
        return simulation.snapshot()


@router.post("/advance", response_model=TerminalState)
def advance_simulation(request: AdvanceRequest, session_id: SessionId = "default"):
    with lock:
        simulation = get_session(session_id)
        return simulation.advance(request.seconds)


@router.post("/reset", response_model=TerminalState)
def reset_simulation(session_id: SessionId = "default"):
    with lock:
        simulation = replace_session(session_id)
        return simulation.snapshot()


from fastapi import HTTPException
from app.simulation.disruptions import schedule_disruption


class DisruptionRequest(BaseModel):
    resource_id: str = Field(min_length=1)
    duration_s: int = Field(
        default=120,
        ge=30,
        le=1800,
        multiple_of=30,
    )


@router.post("/disruptions", response_model=TerminalState)
def inject_disruption(request: DisruptionRequest, session_id: SessionId = "default"):
    with lock:
        simulation = get_session(session_id)
        try:
            schedule_disruption(
                simulation.state,
                request.resource_id,
                request.duration_s,
                simulation.TICK_SECONDS,
            )
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error))

        return simulation.snapshot()


from app.services.analytics import calculate_metrics
from app.services.comparison import compare_scenarios


@router.get("/metrics")
def get_metrics(session_id: SessionId = "default"):
    with lock:
        simulation = get_session(session_id)
        return calculate_metrics(simulation.snapshot())


class ComparisonRequest(BaseModel):
    resource_id: str = Field(min_length=1)
    duration_s: int = Field(
        default=600, ge=30, le=1800, multiple_of=30
    )
    horizon_s: int = Field(
        default=1200, ge=60, le=7200, multiple_of=30
    )


@router.post("/compare")
def compare_simulation(request: ComparisonRequest):
    try:
        return compare_scenarios(
            request.resource_id,
            request.duration_s,
            request.horizon_s,
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.get("/dashboard")
def get_dashboard(session_id: SessionId = "default"):
    with lock:
        simulation = get_session(session_id)
        state = simulation.snapshot()

        return {
            "state": state,
            "metrics": calculate_metrics(state),
            "recovery_options": recovery_options(state),
        }


from app.optimization.recovery import process_recovery


@router.post("/incident-demo", response_model=TerminalState)
def load_incident_demo(session_id: SessionId = "default"):
    with lock:
        simulation = replace_session(session_id)
        return simulation.snapshot()


class ApprovalRequest(BaseModel):
    expected_revision: int = Field(ge=0)


@router.post("/recovery/approve", response_model=TerminalState)
def approve_recovery(request: ApprovalRequest, session_id: SessionId = "default"):
    with lock:
        simulation = get_session(session_id)
        state = simulation.state

        if state.revision != request.expected_revision:
            raise HTTPException(
                status_code=409,
                detail="Terminal state changed. Review the updated plan.",
            )

        if not recovery_options(state):
            raise HTTPException(
                status_code=409,
                detail="No feasible recovery assignment available.",
            )

        previous_policy = state.recovery_enabled

        try:
            state.recovery_enabled = True
            process_recovery(state, simulation.emit)
        finally:
            state.recovery_enabled = previous_policy

        state.revision += 1

        return simulation.snapshot()


from app.simulation.digital_twin_replay import create_digital_twin_replay


@router.get("/digital-twin-replay")
def get_digital_twin_replay():
    return create_digital_twin_replay()


from app.services.planner import build_plan, clone_engine


class PlannerApprovalRequest(BaseModel):
    vessel_id: str = Field(min_length=1)
    berth_id: str = Field(min_length=1)
    expected_revision: int = Field(ge=0)


@router.get("/planner")
def get_planner(
    vessel_id: str | None = None,
    session_id: SessionId = "default",
):
    with lock:
        engine = get_session(session_id)
        snapshot_engine = clone_engine(engine)

    return build_plan(snapshot_engine, vessel_id)


@router.post("/planner/approve", response_model=TerminalState)
def approve_planner(
    request: PlannerApprovalRequest,
    session_id: SessionId = "default",
):
    with lock:
        engine = get_session(session_id)

        if engine.state.revision != request.expected_revision:
            raise HTTPException(
                status_code=409,
                detail="Schedule changed. Review the latest forecast.",
            )

        snapshot_engine = clone_engine(engine)

    plan = build_plan(
        snapshot_engine,
        request.vessel_id,
    )

    selected = plan["selected"]

    alternative = next(
        (
            a for a in plan["alternatives"]
            if a["berth_id"] == request.berth_id
        ),
        None,
    )

    if (
        not selected
        or selected["id"] != request.vessel_id
        or not alternative
        or not alternative["can_approve"]
    ):
        raise HTTPException(
            status_code=409,
            detail="Berth assignment is no longer feasible.",
        )

    with lock:
        latest = get_session(session_id)

        if (
            latest is not engine
            or latest.state.revision != request.expected_revision
        ):
            raise HTTPException(
                status_code=409,
                detail="Schedule changed during review.",
            )

        latest.planned_berths[request.vessel_id] = (
            request.berth_id
        )

        latest.emit(
            "plan_approved",
            request.vessel_id,
            (
                f"{selected['name']} assigned planned berth "
                f"{request.berth_id}"
            ),
        )

        latest.state.revision += 1

        return latest.snapshot()


from app.services.cargo import build_cargo_worklist
from app.simulation.dispatch import cargo_hold_reason


class CargoReleaseRequest(BaseModel):
    container_ids: list[str] = Field(
        min_length=1,
        max_length=250,
    )


class CargoInspectionRequest(BaseModel):
    container_id: str = Field(min_length=1)


@router.get("/cargo")
def get_cargo(session_id: SessionId = "default"):
    with lock:
        engine = get_session(session_id)
        state = engine.snapshot()

    return build_cargo_worklist(state)


@router.post("/cargo/release", response_model=TerminalState)
def request_cargo_release(
    request: CargoReleaseRequest,
    session_id: SessionId = "default",
):
    with lock:
        engine = get_session(session_id)
        state = engine.state

        containers = {
            cargo.id: cargo
            for cargo in state.containers
        }

        requested_ids = list(dict.fromkeys(request.container_ids))

        # Validate the complete batch before modifying anything.
        for cargo_id in requested_ids:
            cargo = containers.get(cargo_id)

            if cargo is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Container {cargo_id} not found.",
                )

            reason = cargo_hold_reason(state, cargo)

            if reason is not None:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        f"{cargo_id} cannot be released: "
                        f"{reason.replace('_', ' ')}"
                    ),
                )

        already_requested = {
            event.resource_id
            for event in state.events
            if event.event_type == "cargo_release_requested"
        }

        changed = False

        for cargo_id in requested_ids:
            if cargo_id not in already_requested:
                engine.emit(
                    "cargo_release_requested",
                    cargo_id,
                    "Dispatch release requested by terminal operator",
                )
                changed = True

        if changed:
            state.revision += 1

        return engine.snapshot()


@router.post("/cargo/inspection", response_model=TerminalState)
def request_cargo_inspection(
    request: CargoInspectionRequest,
    session_id: SessionId = "default",
):
    with lock:
        engine = get_session(session_id)
        state = engine.state

        cargo = next(
            (
                container for container in state.containers
                if container.id == request.container_id
            ),
            None,
        )

        if cargo is None:
            raise HTTPException(
                status_code=404,
                detail="Container not found.",
            )

        if (
            cargo.location_type in ("truck", "train", "dispatched")
            or cargo_hold_reason(state, cargo)
            not in ("reefer_alert", "temperature_missing")
        ):
            raise HTTPException(
                status_code=409,
                detail="Container is not eligible for reefer inspection.",
            )

        already_requested = any(
            event.resource_id == cargo.id
            and event.event_type == "reefer_inspection_requested"
            for event in state.events
        )

        if not already_requested:
            engine.emit(
                "reefer_inspection_requested",
                cargo.id,
                "Reefer inspection requested. Dispatch hold remains active.",
            )

            state.revision += 1

        return engine.snapshot()


from app.services.cargo_worklist import build_worklist
from app.simulation.dispatch import cargo_hold_reason


class CargoReleaseRequest(BaseModel):
    container_ids: list[str] = Field(min_length=1, max_length=200)
    expected_revision: int = Field(ge=0)


class ReeferInspectionRequest(BaseModel):
    container_id: str = Field(min_length=1)


@router.get("/cargo-worklist")
def get_cargo_worklist(session_id: SessionId = "default"):
    with lock:
        engine = get_session(session_id)
        return build_worklist(engine.snapshot())


@router.post("/cargo-worklist/release", response_model=TerminalState)
def release_cargo_worklist(
    request: CargoReleaseRequest,
    session_id: SessionId = "default",
):
    with lock:
        engine = get_session(session_id)
        state = engine.state

        if state.revision != request.expected_revision:
            raise HTTPException(
                status_code=409,
                detail="Cargo state changed. Review again.",
            )

        containers = {c.id: c for c in state.containers}

        ids = list(dict.fromkeys(request.container_ids))

        for cargo_id in ids:
            cargo = containers.get(cargo_id)

            if cargo is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Container {cargo_id} not found.",
                )

            hold = cargo_hold_reason(state, cargo)

            if hold:
                raise HTTPException(
                    status_code=409,
                    detail=f"{cargo_id}: {hold}",
                )

        existing = {
            e.resource_id
            for e in state.events
            if e.event_type == "cargo_release_requested"
        }

        changed = False

        for cargo_id in ids:
            if cargo_id not in existing:
                engine.emit(
                    "cargo_release_requested",
                    cargo_id,
                    f"Release reviewed for {cargo_id}; queued for dispatch",
                )
                changed = True

        if changed:
            state.revision += 1

        return engine.snapshot()


@router.post("/cargo-worklist/inspection", response_model=TerminalState)
def request_reefer_inspection(
    request: ReeferInspectionRequest,
    session_id: SessionId = "default",
):
    with lock:
        engine = get_session(session_id)
        state = engine.state

        cargo = next(
            (
                c for c in state.containers
                if c.id == request.container_id
            ),
            None,
        )

        if cargo is None:
            raise HTTPException(status_code=404, detail="Container not found")

        if (
            cargo.cargo_type != "reefer"
            or cargo.location_type in ("truck", "train", "dispatched")
            or (
                cargo.temperature_c is not None
                and cargo.temperature_c <= 4.0
            )
        ):
            raise HTTPException(
                status_code=409,
                detail="No active terminal reefer alert.",
            )

        exists = any(
            e.resource_id == cargo.id
            and e.event_type == "reefer_inspection_requested"
            for e in state.events
        )

        if not exists:
            engine.emit(
                "reefer_inspection_requested",
                cargo.id,
                f"Reefer inspection requested for {cargo.id}; dispatch remains blocked",
            )

            state.revision += 1

        return engine.snapshot()


from app.services.resource_readiness import (
    resource_view,
    perform_intervention,
)


class ResourceInterventionRequest(BaseModel):
    truck_id: str = Field(min_length=1)
    replacement_id: str | None = None
    expected_revision: int = Field(ge=0)


@router.get("/resource-readiness")
def get_resource_readiness(session_id: SessionId = "default"):
    with lock:
        engine = get_session(session_id)
        return resource_view(engine.snapshot())


@router.post("/resource-readiness/intervene", response_model=TerminalState)
def intervene_resource(
    request: ResourceInterventionRequest,
    session_id: SessionId = "default",
):
    with lock:
        engine = get_session(session_id)

        if engine.state.revision != request.expected_revision:
            raise HTTPException(
                status_code=409,
                detail="Resource availability changed. Review again.",
            )

        try:
            return perform_intervention(
                engine,
                request.truck_id,
                request.replacement_id,
            )
        except ValueError as error:
            raise HTTPException(
                status_code=409,
                detail=str(error),
            )


from typing import Literal
from app.services.recovery_sandbox import calculate_sandbox


class RecoverySandboxRequest(BaseModel):
    selected: list[Literal[
        "crane", "truck", "rail", "yard", "priority"
    ]] = Field(default_factory=list, max_length=5)

    durations: dict[str, int] = Field(
        default_factory=dict
    )

    policy: Literal[
        "reassign", "reassign_reroute"
    ] = "reassign_reroute"


@router.post("/recovery-sandbox")
def run_recovery_sandbox(request: RecoverySandboxRequest):
    if any(
        key not in ("crane", "truck", "rail", "yard")
        or not 1 <= minutes <= 30
        for key, minutes in request.durations.items()
    ):
        raise HTTPException(
            status_code=400,
            detail="Disruption duration must be 1–30 minutes.",
        )

    return calculate_sandbox(
        list(set(request.selected)),
        request.durations,
        request.policy,
    )
