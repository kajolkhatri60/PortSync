import simpy

from app.models.domain import (
    TerminalState,
    SimulationEvent,
    ResourceStatus,
    VesselStatus,
    CargoType,
    TransportMode,
)
from app.simulation.seed import create_demo_state


from app.simulation.dispatch import process_dispatch


from app.simulation.disruptions import process_disruptions


from app.optimization.recovery import process_recovery, build_candidates
from app.simulation.shift_flow import keep_shift_supplied, service_fleet


class TerminalSimulation:
    TICK_SECONDS = 30

    def __init__(self, initial_state: TerminalState | None = None):
        self.state = (
            initial_state.model_copy(deep=True)
            if initial_state is not None
            else create_demo_state()
        )

        self.env = simpy.Environment(
            initial_time=self.state.time_s
        )

        self.planned_berths: dict[str, str] = {}
        self.crane_credits = {
            crane.id: 0.0 for crane in self.state.cranes
        }

    def emit(self, event_type, resource_id, message):
        self.state.events.append(
            SimulationEvent(
                id=f"EV-{len(self.state.events) + 1:06d}",
                time_s=self.state.time_s,
                event_type=event_type,
                resource_id=resource_id,
                message=message,
            )
        )

    def process_arrivals(self):
        for vessel in self.state.vessels:
            if (
                vessel.status == VesselStatus.APPROACHING
                and vessel.arrival_time_s <= self.state.time_s
            ):
                vessel.status = VesselStatus.WAITING

                self.emit(
                    "vessel_arrived",
                    vessel.id,
                    f"{vessel.name} arrived at terminal",
                )

    def allocate_berths(self):
        held = None

        if (
            self.state.scenario_id == "incident-demo"
            and not self.state.recovery_enabled
        ):
            options = build_candidates(self.state)

            if options:
                held = max(
                    options,
                    key=lambda option: option[3],
                )[1].id

        waiting = sorted(
            (
                vessel for vessel in self.state.vessels
                if vessel.status == VesselStatus.WAITING
            ),
            key=lambda vessel: (
                -int(vessel.priority),
                vessel.arrival_time_s,
            ),
        )

        for vessel in waiting:
            planned = self.planned_berths.get(vessel.id)

            for berth in self.state.berths:
                if planned and berth.id != planned:
                    continue
                if (
                    berth.id == held
                    or berth.status != ResourceStatus.AVAILABLE
                ):
                    continue

                if vessel.length_m > berth.max_length_m:
                    continue

                if vessel.draft_m > berth.max_draft_m:
                    continue

                crane = next(
                    (
                        crane for crane in self.state.cranes
                        if crane.berth_id == berth.id
                        and crane.status == ResourceStatus.AVAILABLE
                    ),
                    None,
                )

                if crane is None:
                    continue

                self.planned_berths.pop(vessel.id, None)
                vessel.assigned_berth_id = berth.id
                vessel.status = VesselStatus.UNLOADING
                berth.status = ResourceStatus.OPERATING
                crane.status = ResourceStatus.OPERATING

                self.emit(
                    "berth_allocated",
                    vessel.id,
                    f"{vessel.name} allocated to {berth.id}",
                )

                break

    def yard_occupancy(self, yard_id):
        return sum(
            container.size_teu
            for container in self.state.containers
            if container.location_type == "yard"
            and container.location_id == yard_id
        )

    def find_yard(self, container):
        eligible = []

        for yard in self.state.yards:
            if yard.status != ResourceStatus.AVAILABLE:
                continue

            if (
                container.cargo_type == CargoType.REEFER
                and not yard.supports_reefer
            ):
                continue

            if (
                container.cargo_type == CargoType.HAZARDOUS
                and not yard.supports_hazardous
            ):
                continue

            if (
                container.cargo_type == CargoType.DRY
                and yard.supports_reefer
            ):
                continue

            if (
                self.yard_occupancy(yard.id)
                + container.size_teu
                > yard.capacity_teu
            ):
                continue

            eligible.append(yard)

        if not eligible:
            return None

        return min(
            eligible,
            key=lambda yard: (
                container.transport_mode == TransportMode.RAIL
                and yard.id != "Y-RL",
                self.yard_occupancy(yard.id)
                / yard.capacity_teu,
            ),
        )

    def process_unloading(self):
        for crane in self.state.cranes:
            if crane.status != ResourceStatus.OPERATING:
                self.crane_credits[crane.id] = 0.0
                continue

            vessel = next(
                (
                    vessel for vessel in self.state.vessels
                    if vessel.assigned_berth_id == crane.berth_id
                    and vessel.status == VesselStatus.UNLOADING
                ),
                None,
            )

            if vessel is None:
                self.crane_credits[crane.id] = 0.0
                continue

            self.crane_credits[crane.id] += (
                crane.moves_per_hour
                * self.TICK_SECONDS
                / 3600
            )

            moves = int(self.crane_credits[crane.id])
            self.crane_credits[crane.id] -= moves

            for _ in range(moves):
                container = next(
                    (
                        container
                        for container in self.state.containers
                        if container.vessel_id == vessel.id
                        and container.location_type == "vessel"
                    ),
                    None,
                )

                if container is None:
                    break

                yard = self.find_yard(container)

                if yard is None:
                    break

                container.location_type = "yard"
                container.location_id = yard.id

                self.emit(
                    "container_unloaded",
                    container.id,
                    f"{container.id} transferred to {yard.id}",
                )

        self.process_departures()

    def process_departures(self):
        for vessel in self.state.vessels:
            if vessel.status != VesselStatus.UNLOADING:
                continue

            remaining = any(
                container.vessel_id == vessel.id
                and container.location_type == "vessel"
                for container in self.state.containers
            )

            if remaining:
                continue

            berth_id = vessel.assigned_berth_id
            vessel.status = VesselStatus.DEPARTED
            vessel.assigned_berth_id = None

            for berth in self.state.berths:
                if berth.id == berth_id:
                    berth.status = ResourceStatus.AVAILABLE

            for crane in self.state.cranes:
                if (
                    crane.berth_id == berth_id
                    and crane.status == ResourceStatus.OPERATING
                ):
                    crane.status = ResourceStatus.AVAILABLE

            self.emit(
                "vessel_departed",
                vessel.id,
                f"{vessel.name} departed from {berth_id}",
            )

    def _advance_process(self, seconds):
        for _ in range(seconds // self.TICK_SECONDS):
            yield self.env.timeout(self.TICK_SECONDS)

            self.state.time_s = int(self.env.now)

            process_disruptions(self.state, self.emit, self.TICK_SECONDS)
            self.process_unloading()
            process_recovery(self.state, self.emit)
            self.process_arrivals()
            keep_shift_supplied(self.state, self.emit)
            self.allocate_berths()

            service_fleet(self.state, self.emit)
            process_dispatch(self.state, self.emit, self.TICK_SECONDS)
            self.state.revision += 1

    def advance(self, seconds: int = 30):
        if seconds <= 0 or seconds % self.TICK_SECONDS != 0:
            raise ValueError(
                "Advance duration must be a positive multiple of 30"
            )

        self.env.run(
            until=self.env.process(
                self._advance_process(seconds)
            )
        )

        return self.snapshot()

    def snapshot(self):
        return TerminalState.model_validate(
            self.state.model_dump()
        )
