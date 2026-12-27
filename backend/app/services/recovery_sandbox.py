from app.models.domain import (
    CargoType,
    Priority,
    ResourceStatus,
    TransportMode,
    VesselStatus,
)
from app.simulation.engine import TerminalSimulation
from app.simulation.seed import create_demo_state
from app.simulation.disruptions import schedule_disruption
from app.simulation.dispatch import (
    ready_cargo,
    assign_road_trip,
    MIN_FUEL_RESERVE,
    TRIP_FUEL_PERCENT,
    ROAD_TRAVEL_S,
    TRUCK_RETURN_S,
)

HORIZON = 3600
STEP = 30

DEFAULT_DURATIONS = {
    "crane": 18,
    "truck": 12,
    "rail": 20,
    "yard": 15,
}


def initial_manifest(selected):
    state = create_demo_state()
    state.scenario_id = "recovery-sandbox"

    # Same priority arrival in every comparison.
    if "priority" in selected:
        approaching = [
            v for v in state.vessels
            if v.status == VesselStatus.APPROACHING
        ]
        if approaching:
            vessel = max(
                approaching,
                key=lambda v: (
                    v.length_m,
                    v.arrival_time_s,
                ),
            )
            vessel.priority = Priority.HIGH
            vessel.arrival_time_s = 120

    return state


def rail_deadlines(state):
    departures = sorted(
        t.departure_time_s for t in state.trains
    )
    vessels = {
        v.id: v for v in state.vessels
    }
    deadlines = {}

    for c in state.containers:
        if c.transport_mode != TransportMode.RAIL:
            continue

        ready_after = (
            vessels[c.vessel_id].arrival_time_s + 180
        )

        departure = next(
            (t for t in departures if t >= ready_after),
            None,
        )

        if departure is not None:
            # Planned inland delivery, including rail travel.
            deadlines[c.id] = departure + 180

    return deadlines


def unavailable(resource):
    return resource.status in (
        ResourceStatus.OUT_OF_SERVICE,
        ResourceStatus.RESTRICTED,
        ResourceStatus.MAINTENANCE,
    )


def install_disruptions(engine, selected, durations):
    state = engine.state

    targets = {
        "crane": next(
            (c for c in state.cranes if c.id == "C2"),
            state.cranes[0],
        ),
        "truck": next(
            (t for t in state.trucks if t.id == "T-24"),
            state.trucks[0],
        ),
        "rail": min(
            state.trains,
            key=lambda t: t.departure_time_s,
        ),
    }

    for kind, resource in targets.items():
        if kind in selected:
            schedule_disruption(
                state,
                resource.id,
                durations[kind] * 60,
                STEP,
            )

    yard = None

    if "yard" in selected:
        yard = max(
            state.yards,
            key=lambda y: y.capacity_teu,
        )
        yard.status = ResourceStatus.RESTRICTED

        engine.emit(
            "yard_congestion",
            yard.id,
            f"{yard.name} temporarily restricted",
        )

    return yard


def divert_rail_cargo(engine, deadlines):
    state = engine.state

    rail_blocked = any(
        unavailable(t)
        and t.arrived_at_s is None
        for t in state.trains
    )

    if not rail_blocked:
        return

    drivers = {
        d.id: d for d in state.drivers
    }

    # Preserve normal road dispatch priority.
    if ready_cargo(state, TransportMode.ROAD):
        return

    candidates = [
        c for c in ready_cargo(
            state, TransportMode.RAIL
        )
        if c.cargo_type == CargoType.DRY
        and c.id in deadlines
    ]

    candidates.sort(
        key=lambda c: deadlines[c.id]
    )

    for truck in state.trucks:
        if not candidates:
            break

        driver = drivers.get(truck.driver_id)

        if (
            truck.status != ResourceStatus.AVAILABLE
            or truck.task_due_s is not None
            or truck.active_container_id is not None
            or truck.fuel_percent <
                MIN_FUEL_RESERVE + TRIP_FUEL_PERCENT
            or driver is None
            or not driver.qualified
            or driver.status != ResourceStatus.AVAILABLE
            or driver.shift_remaining_s <
                ROAD_TRAVEL_S + TRUCK_RETURN_S
        ):
            continue

        cargo = candidates.pop(0)

        cargo.transport_mode = TransportMode.ROAD

        assign_road_trip(
            state,
            truck,
            driver,
            cargo,
            engine.emit,
        )

        engine.emit(
            "cargo_diverted",
            cargo.id,
            f"{cargo.id} diverted to road via {truck.id}",
        )


def frame(engine):
    state = engine.state

    yard = next(
        (y for y in state.yards if y.id == "Y-RL"),
        state.yards[0],
    )

    yard_used = sum(
        c.size_teu for c in state.containers
        if c.location_type == "yard"
        and c.location_id == yard.id
    )

    berths = []

    for berth in state.berths:
        crane = next(
            c for c in state.cranes
            if c.berth_id == berth.id
        )

        vessel = next(
            (
                v for v in state.vessels
                if v.assigned_berth_id == berth.id
                and v.status != VesselStatus.DEPARTED
            ),
            None,
        )

        berths.append({
            "id": berth.id,
            "crane": crane.id,
            "blocked": unavailable(crane),
            "vessel": (
                {
                    "id": vessel.id,
                    "name": vessel.name,
                }
                if vessel else None
            ),
        })

    waiting = [
        {"id": v.id, "name": v.name}
        for v in state.vessels
        if v.status == VesselStatus.WAITING
    ]

    actions = [
        e.message
        for e in state.events
        if e.event_type in (
            "recovery_started",
            "recovery_completed",
            "berth_plan_reassigned",
            "cargo_diverted",
            "disruption_resolved",
        )
    ]

    rail_service = [
        t for t in state.trains
        if t.arrived_at_s is None
    ]

    return {
        "time_s": state.time_s,
        "berths": berths,
        "waiting": waiting,
        "yard_used": yard_used,
        "yard_capacity": yard.capacity_teu,
        "rail_status": (
            "DELAYED"
            if any(unavailable(t) for t in rail_service)
            else "OPEN" if rail_service
            else "COMPLETE"
        ),
        "road_status": (
            "OPEN"
            if any(
                not unavailable(t)
                and t.fuel_percent >= MIN_FUEL_RESERVE
                for t in state.trucks
            )
            else "BLOCKED"
        ),
        "dispatched": sum(
            c.location_type == "dispatched"
            for c in state.containers
        ),
        "total": len(state.containers),
        "action": actions[-1] if actions else None,
    }



def observation_tracker(initial):
    return {
        "series": [],
        "first_berth": {},
        "departures": {},
        "peak_yard": 0.0,
        "initially_berthed": {
            v.id for v in initial.vessels
            if v.assigned_berth_id is not None
        },
    }


def observe_terminal(state, tracker):
    for vessel in state.vessels:
        if vessel.assigned_berth_id is not None:
            tracker["first_berth"].setdefault(
                vessel.id,
                (
                    state.time_s,
                    vessel.assigned_berth_id,
                ),
            )

        if vessel.status == VesselStatus.DEPARTED:
            tracker["departures"].setdefault(
                vessel.id,
                state.time_s,
            )

    for yard in state.yards:
        used = sum(
            c.size_teu
            for c in state.containers
            if c.location_type == "yard"
            and c.location_id == yard.id
        )

        occupancy = (
            used / max(1, yard.capacity_teu) * 100
        )

        tracker["peak_yard"] = max(
            tracker["peak_yard"],
            occupancy,
        )

    if state.time_s in (900, 1800, 2700, 3600):
        tracker["series"].append({
            "minute": state.time_s // 60,
            "dispatched": sum(
                c.location_type == "dispatched"
                for c in state.containers
            ),
        })


def measure_analytics(state, tracker):
    vessels = []
    completed_service = []

    for vessel in state.vessels:
        assignment = tracker["first_berth"].get(
            vessel.id
        )

        arrival = vessel.arrival_time_s

        departure = tracker["departures"].get(
            vessel.id
        )

        berth_time = (
            assignment[0] if assignment else None
        )

        waiting = max(
            0,
            (
                berth_time
                if berth_time is not None
                else state.time_s
            ) - arrival,
        )

        berth_elapsed = (
            max(
                0,
                (
                    departure
                    if departure is not None
                    else state.time_s
                ) - berth_time,
            )
            if berth_time is not None
            else 0
        )

        initially_berthed = (
            vessel.id in tracker["initially_berthed"]
        )

        if (
            not initially_berthed
            and departure is not None
            and berth_time is not None
        ):
            completed_service.append(
                berth_elapsed / 60
            )

        vessels.append({
            "id": vessel.id,
            "name": vessel.name,
            "berth": (
                assignment[1] if assignment else None
            ),
            "waiting_minutes": round(
                waiting / 60, 2
            ),
            "berth_minutes": round(
                berth_elapsed / 60, 2
            ),
            "initially_berthed": initially_berthed,
            "completed": departure is not None,
            "arrived": arrival <= state.time_s,
        })

    return {
        "cargo_series": tracker["series"],
        "vessels": vessels,
        "peak_yard_percent": round(
            tracker["peak_yard"], 1
        ),
        "completed_arrivals": len(completed_service),
        "within_target_count": sum(
            5 <= value <= 7
            for value in completed_service
        ),
        "mean_berth_minutes": (
            round(
                sum(completed_service)
                / len(completed_service),
                2,
            )
            if completed_service else None
        ),
    }



def install_original_berth_plan(engine):
    state = engine.state

    vessel = next(
        (
            v for v in state.vessels
            if v.name == "MV Konkan"
        ),
        None,
    )

    berth = next(
        (b for b in state.berths if b.id == "B2"),
        None,
    )

    if (
        vessel is not None
        and berth is not None
        and vessel.length_m <= berth.max_length_m
        and vessel.draft_m <= berth.max_draft_m
    ):
        engine.planned_berths[vessel.id] = berth.id


def replan_sandbox_berths(engine):
    state = engine.state

    def feasible(vessel, berth):
        return (
            berth.status == ResourceStatus.AVAILABLE
            and vessel.length_m <= berth.max_length_m
            and vessel.draft_m <= berth.max_draft_m
            and any(
                crane.berth_id == berth.id
                and crane.status == ResourceStatus.AVAILABLE
                for crane in state.cranes
            )
        )

    for vessel in state.vessels:
        if vessel.status not in (
            VesselStatus.APPROACHING,
            VesselStatus.WAITING,
        ):
            continue

        if vessel.arrival_time_s > state.time_s + STEP:
            continue

        planned_id = engine.planned_berths.get(
            vessel.id
        )

        if not planned_id:
            continue

        planned = next(
            (
                b for b in state.berths
                if b.id == planned_id
            ),
            None,
        )

        if planned and feasible(vessel, planned):
            continue

        reserved = {
            berth_id
            for vessel_id, berth_id
            in engine.planned_berths.items()
            if vessel_id != vessel.id
        }

        alternatives = [
            b for b in state.berths
            if b.id != planned_id
            and b.id not in reserved
            and feasible(vessel, b)
        ]

        if not alternatives:
            continue

        replacement = min(
            alternatives,
            key=lambda b: b.id,
        )

        engine.planned_berths[vessel.id] = replacement.id

        engine.emit(
            "berth_plan_reassigned",
            vessel.id,
            f"Reassign {vessel.name} from "
            f"{planned_id} to {replacement.id}",
        )


def run_variant(
    initial,
    selected,
    durations,
    policy,
    deadlines,
    include_frames=True,
):
    engine = TerminalSimulation(
        initial_state=initial
    )

    install_original_berth_plan(engine)

    engine.state.recovery_enabled = (
        policy != "without"
    )

    yard = install_disruptions(
        engine, selected, durations
    )

    frames = [frame(engine)] if include_frames else []

    tracker = observation_tracker(initial)
    observe_terminal(engine.state, tracker)

    waiting_seconds = 0
    dispatched_30 = 0

    for elapsed in range(STEP, HORIZON + 1, STEP):
        waiting_seconds += STEP * sum(
            v.status == VesselStatus.WAITING
            for v in engine.state.vessels
        )

        if (
            yard is not None
            and elapsed >= durations["yard"] * 60
            and yard.status == ResourceStatus.RESTRICTED
        ):
            yard.status = ResourceStatus.AVAILABLE
            engine.emit(
                "yard_restored",
                yard.id,
                f"{yard.name} congestion cleared",
            )

        if policy != "without":
            replan_sandbox_berths(engine)

        engine.advance(STEP)

        if policy == "reassign_reroute":
            divert_rail_cargo(engine, deadlines)

        observe_terminal(engine.state, tracker)

        if elapsed == 1800:
            dispatched_30 = sum(
                c.location_type == "dispatched"
                for c in engine.state.containers
            )

        if include_frames:
            frames.append(frame(engine))

    state = engine.state
    cargo = {c.id: c for c in state.containers}

    misses = sum(
        cargo[cid].dispatched_at_s is None
        or cargo[cid].dispatched_at_s > deadline
        for cid, deadline in deadlines.items()
    )

    diversions = sum(
        e.event_type == "cargo_diverted"
        for e in state.events
    )

    actions = [
        {
            "time_s": e.time_s,
            "message": e.message,
        }
        for e in state.events
        if e.event_type in (
            "recovery_started",
            "recovery_completed",
            "berth_plan_reassigned",
            "cargo_diverted",
        )
    ]

    return {
        "frames": frames,
        "metrics": {
            "waiting_minutes": round(
                waiting_seconds / 60, 1
            ),
            "dispatched_30": dispatched_30,
            "rail_deadline_misses": misses,
            "diversions": diversions,
            "model_cost_units": diversions * 2,
        },
        "analytics": measure_analytics(
            state, tracker
        ),
        "actions": actions,
    }


def calculate_sandbox(selected, durations, policy):
    durations = {
        **DEFAULT_DURATIONS,
        **durations,
    }

    initial = initial_manifest(selected)
    deadlines = rail_deadlines(initial)

    healthy = run_variant(
        initial, [], durations,
        "without", deadlines, False,
    )

    without = run_variant(
        initial, selected, durations,
        "without", deadlines,
    )

    optimized = run_variant(
        initial, selected, durations,
        policy, deadlines,
    )

    return {
        "step_s": STEP,
        "horizon_s": HORIZON,
        "vessels_total": len(initial.vessels),
        "deadline_count": len(deadlines),
        "healthy": healthy["metrics"],
        "without": without,
        "optimized": optimized,
    }
