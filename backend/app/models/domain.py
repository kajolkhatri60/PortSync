from enum import StrEnum, IntEnum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ResourceStatus(StrEnum):
    AVAILABLE = "available"
    RESERVED = "reserved"
    OPERATING = "operating"
    RESTRICTED = "restricted"
    MAINTENANCE = "maintenance"
    OUT_OF_SERVICE = "out_of_service"


class VesselStatus(StrEnum):
    APPROACHING = "approaching"
    WAITING = "waiting"
    BERTHED = "berthed"
    UNLOADING = "unloading"
    REBERTHING = "reberthing"
    DEPARTED = "departed"


class CargoType(StrEnum):
    DRY = "dry"
    REEFER = "reefer"
    HAZARDOUS = "hazardous"


class TransportMode(StrEnum):
    ROAD = "road"
    RAIL = "rail"


class Priority(IntEnum):
    LOW = 1
    NORMAL = 2
    HIGH = 3


class Entity(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        validate_assignment=True,
    )

    id: str = Field(min_length=1)


class Vessel(Entity):
    name: str
    arrival_time_s: int = Field(ge=0)
    length_m: float = Field(gt=0)
    draft_m: float = Field(gt=0)
    priority: Priority = Priority.NORMAL
    status: VesselStatus = VesselStatus.APPROACHING
    assigned_berth_id: str | None = None
    reberth_target_id: str | None = None
    reberth_due_s: int | None = None


class Berth(Entity):
    max_length_m: float = Field(gt=0)
    max_draft_m: float = Field(gt=0)
    status: ResourceStatus = ResourceStatus.AVAILABLE


class Crane(Entity):
    berth_id: str
    moves_per_hour: float = Field(gt=0)
    status: ResourceStatus = ResourceStatus.AVAILABLE
    vibration_mm_s: float = Field(default=0, ge=0)
    temperature_c: float | None = None


class Driver(Entity):
    name: str
    status: ResourceStatus = ResourceStatus.AVAILABLE
    shift_remaining_s: int = Field(ge=0)
    qualified: bool = True


class Truck(Entity):
    fuel_percent: float = Field(ge=0, le=100)
    status: ResourceStatus = ResourceStatus.AVAILABLE
    driver_id: str | None = None
    location: str
    active_container_id: str | None = None
    origin_yard_id: str | None = None
    task_started_s: int | None = None
    task_due_s: int | None = None


class Container(Entity):
    vessel_id: str
    dispatched_at_s: int | None = None
    cargo_type: CargoType
    size_teu: Literal[1, 2] = 1
    priority: Priority = Priority.NORMAL
    transport_mode: TransportMode
    customs_cleared: bool = False
    temperature_c: float | None = None
    location_type: Literal[
        "vessel", "berth", "yard",
        "truck", "train", "dispatched"
    ] = "vessel"
    location_id: str | None = None


class Yard(Entity):
    name: str
    capacity_teu: int = Field(gt=0)
    supports_reefer: bool = False
    supports_hazardous: bool = False
    status: ResourceStatus = ResourceStatus.AVAILABLE


class Train(Entity):
    departure_time_s: int = Field(ge=0)
    departed_at_s: int | None = None
    arrived_at_s: int | None = None
    delay_s: int = Field(default=0, ge=0)
    capacity_teu: int = Field(gt=0)
    status: ResourceStatus = ResourceStatus.AVAILABLE


class SimulationEvent(Entity):
    time_s: int = Field(ge=0)
    event_type: str
    resource_id: str | None = None
    message: str


class Disruption(Entity):
    resource_id: str
    start_time_s: int
    end_time_s: int
    status: Literal["scheduled", "active", "resolved"] = "scheduled"
    previous_status: ResourceStatus | None = None


class TerminalState(BaseModel):
    scenario_id: str
    recovery_enabled: bool = True
    time_s: int = Field(default=0, ge=0)
    revision: int = Field(default=0, ge=0)

    vessels: list[Vessel] = Field(default_factory=list)
    berths: list[Berth] = Field(default_factory=list)
    cranes: list[Crane] = Field(default_factory=list)
    drivers: list[Driver] = Field(default_factory=list)
    trucks: list[Truck] = Field(default_factory=list)
    containers: list[Container] = Field(default_factory=list)
    yards: list[Yard] = Field(default_factory=list)
    trains: list[Train] = Field(default_factory=list)
    events: list[SimulationEvent] = Field(default_factory=list)
    disruptions: list[Disruption] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_relationships(self):
        collections = (
            self.vessels, self.berths, self.cranes,
            self.drivers, self.trucks, self.containers,
            self.yards, self.trains, self.events,
        )

        ids = [item.id for group in collections for item in group]

        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate entity IDs detected")

        berth_ids = {berth.id for berth in self.berths}
        driver_ids = {driver.id for driver in self.drivers}
        vessel_ids = {vessel.id for vessel in self.vessels}

        for crane in self.cranes:
            if crane.berth_id not in berth_ids:
                raise ValueError(f"Invalid berth for {crane.id}")

        for truck in self.trucks:
            if truck.driver_id and truck.driver_id not in driver_ids:
                raise ValueError(f"Invalid driver for {truck.id}")

        for vessel in self.vessels:
            if (
                vessel.assigned_berth_id
                and vessel.assigned_berth_id not in berth_ids
            ):
                raise ValueError(f"Invalid berth for {vessel.id}")

        for container in self.containers:
            if container.vessel_id not in vessel_ids:
                raise ValueError(f"Invalid vessel for {container.id}")

        return self
