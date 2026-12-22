from app.models.domain import (
    TerminalState, Vessel, VesselStatus, Berth, Crane,
    Driver, Truck, Container, Yard, Train, CargoType,
    TransportMode, ResourceStatus, Priority
)


def create_demo_state() -> TerminalState:
    state = TerminalState(scenario_id="demo-terminal")

    state.berths = [
        Berth(
            id=f"B{i}",
            max_length_m=300 if i != 3 else 200,
            max_draft_m=14 if i != 3 else 10,
            status=(
                ResourceStatus.OPERATING
                if i <= 3 else ResourceStatus.AVAILABLE
            ),
        )
        for i in range(1, 5)
    ]

    state.cranes = [
        Crane(
            id=f"C{i}",
            berth_id=f"B{i}",
            moves_per_hour=120,
            vibration_mm_s=2.4,
            temperature_c=45,
            status=(
                ResourceStatus.OPERATING
                if i <= 3 else ResourceStatus.AVAILABLE
            ),
        )
        for i in range(1, 5)
    ]

    manifest = [
        ("V01", "MV Delta", 0, 6, "B1"),
        ("V02", "MV Coral", 0, 4, "B2"),
        ("V03", "MV Meridian", 0, 3, "B3"),
        ("V04", "MV Eastern Star", 300, 8, None),
        ("V05", "MV Konkan", 600, 12, None),
        ("V06", "MV Ocean Relay", 1200, 10, None),
        ("V07", "MV Coastal Trader", 1320, 8, None),
        ("V08", "MV Goan Horizon", 1740, 10, None),
    ]

    for vessel_id, name, eta, _, berth in manifest:
        state.vessels.append(
            Vessel(
                id=vessel_id,
                name=name,
                arrival_time_s=eta,
                length_m=240 if vessel_id == "V05" else 180,
                draft_m=12 if vessel_id == "V05" else 9,
                status=(
                    VesselStatus.UNLOADING
                    if berth else VesselStatus.APPROACHING
                ),
                assigned_berth_id=berth,
            )
        )

    driver_names = [
        "A. Naik", "S. Patil", "J. Naik",
        "J. Pal", "M. Khan"
    ]

    for i, name in enumerate(driver_names, start=1):
        state.drivers.append(
            Driver(
                id=f"D-{i:02d}",
                name=name,
                shift_remaining_s=7200,
            )
        )

    fuel_levels = [32, 84, 82, 76, 65]
    truck_ids = ["T-23", "T-24", "T-26", "T-28", "T-22"]

    for i, truck_id in enumerate(truck_ids):
        state.trucks.append(
            Truck(
                id=truck_id,
                driver_id=state.drivers[i].id,
                fuel_percent=fuel_levels[i],
                location="Truck staging area",
            )
        )

    state.yards = [
        Yard(id="Y-A", name="Yard A", capacity_teu=16),
        Yard(id="Y-B", name="Yard B", capacity_teu=18),
        Yard(
            id="Y-R",
            name="Reefer Yard",
            capacity_teu=10,
            supports_reefer=True,
        ),
        Yard(id="Y-RL", name="Rail Yard", capacity_teu=20),
    ]

    state.trains = [
        Train(
            id=f"R-{i:02d}",
            departure_time_s=660 + i * 600,
            capacity_teu=13,
        )
        for i in range(3)
    ]

    container_number = 1

    for vessel_id, _, _, cargo_count, _ in manifest:
        for _ in range(cargo_count):
            is_reefer = container_number % 10 == 0

            state.containers.append(
                Container(
                    id=f"PSCU{2601000 + container_number}",
                    vessel_id=vessel_id,
                    cargo_type=(
                        CargoType.REEFER if is_reefer
                        else CargoType.DRY
                    ),
                    temperature_c=3.5 if is_reefer else None,
                    transport_mode=(
                        TransportMode.RAIL
                        if container_number % 2 == 0
                        else TransportMode.ROAD
                    ),
                    priority=(
                        Priority.HIGH if is_reefer
                        else Priority.NORMAL
                    ),
                    customs_cleared=True,
                    location_type="vessel",
                    location_id=vessel_id,
                )
            )

            container_number += 1

    return TerminalState.model_validate(state.model_dump())
