from threading import Lock

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.models.domain import TerminalState
from app.simulation.engine import TerminalSimulation

router = APIRouter(
    prefix="/api/simulation",
    tags=["Simulation"],
)

simulation = TerminalSimulation()
lock = Lock()


class AdvanceRequest(BaseModel):
    seconds: int = Field(
        default=30,
        ge=30,
        le=3600,
        multiple_of=30,
    )


@router.get("/state", response_model=TerminalState)
def get_state():
    with lock:
        return simulation.snapshot()


@router.post("/advance", response_model=TerminalState)
def advance_simulation(request: AdvanceRequest):
    with lock:
        return simulation.advance(request.seconds)


@router.post("/reset", response_model=TerminalState)
def reset_simulation():
    global simulation

    with lock:
        simulation = TerminalSimulation()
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
def inject_disruption(request: DisruptionRequest):
    with lock:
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
