from app.simulation.engine import TerminalSimulation
from app.models.domain import VesselStatus

HORIZON_S = 1800

ACTIVE_STATUSES = {
    "berthed",
    "unloading",
    "reberthing",
}


def clone_engine(engine):
    clone = TerminalSimulation(initial_state=engine.snapshot())

    clone.crane_credits = dict(engine.crane_credits)
    clone.planned_berths = dict(engine.planned_berths)

    return clone


def remaining_cargo(state, vessel_id):
    return [
        c for c in state.containers
        if c.vessel_id == vessel_id
        and c.location_type == "vessel"
    ]


def run_forecast(
    engine,
    vessel_id=None,
    berth_id=None,
):
    sim = clone_engine(engine)

    if vessel_id and berth_id:
        sim.planned_berths[vessel_id] = berth_id

    start = sim.state.time_s
    end = start + HORIZON_S

    slots = []
    opened = {}
    jobs = {}

    active_ids = {
        v.id
        for v in sim.state.vessels
        if v.status in ACTIVE_STATUSES
    }

    active_routes = {
        v.id: [v.assigned_berth_id]
        for v in sim.state.vessels
        if v.id in active_ids
    }

    cargo_ids = {
        c.id for c in remaining_cargo(sim.state, vessel_id)
    } if vessel_id else set()

    resources = {
        "truck_id": None,
        "fuel_percent": None,
        "driver_name": None,
        "yard_name": None,
        "yard_free_teu": None,
        "outbound_s": None,
        "outbound_mode": None,
    }

    def observe():
        state = sim.state
        now = state.time_s

        occupying = {
            v.id: v
            for v in state.vessels
            if v.assigned_berth_id
            and v.status in ACTIVE_STATUSES
        }

        for vid, slot in list(opened.items()):
            vessel = occupying.get(vid)

            if (
                vessel is None
                or vessel.assigned_berth_id != slot["berth_id"]
            ):
                slot["end_s"] = now
                opened.pop(vid)

        for vid, vessel in occupying.items():
            if vid not in opened:
                slot = {
                    "vessel_id": vid,
                    "vessel_name": vessel.name,
                    "berth_id": vessel.assigned_berth_id,
                    "start_s": now,
                    "end_s": end,
                    "fixed": now == start,
                }

                slots.append(slot)
                opened[vid] = slot

                jobs.setdefault(
                    vid,
                    {
                        "berth_id": vessel.assigned_berth_id,
                        "start_s": now,
                        "end_s": None,
                    },
                )

            if vid in active_routes:
                route = active_routes[vid]

                if route[-1] != vessel.assigned_berth_id:
                    route.append(vessel.assigned_berth_id)

        for vessel in state.vessels:
            if (
                vessel.status == VesselStatus.DEPARTED
                and vessel.id in jobs
                and jobs[vessel.id]["end_s"] is None
            ):
                jobs[vessel.id]["end_s"] = now

        if not cargo_ids:
            return

        selected_cargo = [
            c for c in state.containers
            if c.id in cargo_ids
        ]

        for cargo in selected_cargo:
            yard_id = None

            if cargo.location_type == "yard":
                yard_id = cargo.location_id

            elif cargo.location_type == "truck":
                truck = next(
                    (
                        t for t in state.trucks
                        if t.id == cargo.location_id
                    ),
                    None,
                )

                if truck:
                    yard_id = truck.origin_yard_id

                    if resources["truck_id"] is None:
                        driver = next(
                            (
                                d for d in state.drivers
                                if d.id == truck.driver_id
                            ),
                            None,
                        )

                        resources["truck_id"] = truck.id
                        resources["fuel_percent"] = truck.fuel_percent
                        resources["driver_name"] = (
                            driver.name if driver else None
                        )

                    if resources["outbound_s"] is None:
                        resources["outbound_s"] = (
                            truck.task_started_s or now
                        )
                        resources["outbound_mode"] = "Road"

            elif cargo.location_type == "train":
                if resources["outbound_s"] is None:
                    train = next(
                        (
                            t for t in state.trains
                            if t.id == cargo.location_id
                        ),
                        None,
                    )

                    resources["outbound_s"] = (
                        train.departed_at_s
                        if train and train.departed_at_s is not None
                        else now
                    )
                    resources["outbound_mode"] = "Rail"

            if yard_id and resources["yard_name"] is None:
                yard = next(
                    (y for y in state.yards if y.id == yard_id),
                    None,
                )

                if yard:
                    occupied = sum(
                        c.size_teu
                        for c in state.containers
                        if c.location_type == "yard"
                        and c.location_id == yard.id
                    )

                    resources["yard_name"] = yard.name
                    resources["yard_free_teu"] = max(
                        0,
                        yard.capacity_teu - occupied,
                    )

    observe()

    while sim.state.time_s < end:
        sim.advance(sim.TICK_SECONDS)
        observe()

    return {
        "slots": slots,
        "jobs": jobs,
        "resources": resources,
        "active_routes": active_routes,
        "active_jobs_moved": sum(
            len(route) > 1
            for route in active_routes.values()
        ),
    }


def build_plan(engine, selected_id=None):
    state = engine.snapshot()
    now = state.time_s

    baseline = run_forecast(engine)

    candidates = sorted(
        [
            v for v in state.vessels
            if v.status in (
                VesselStatus.APPROACHING,
                VesselStatus.WAITING,
            )
            and v.arrival_time_s <= now + HORIZON_S
        ],
        key=lambda v: (
            v.arrival_time_s,
            -int(v.priority),
            v.id,
        ),
    )

    def baseline_wait(vessel):
        job = baseline["jobs"].get(vessel.id)

        if not job:
            return HORIZON_S + 1

        return max(
            0,
            job["start_s"] - vessel.arrival_time_s,
        )

    selected = next(
        (v for v in candidates if v.id == selected_id),
        None,
    )

    if selected is None and candidates:
        selected = next(
            (
                vessel for vessel in candidates
                if vessel.name == "MV Konkan"
            ),
            None,
        )

        if selected is None:
            selected = max(candidates, key=baseline_wait)

    cranes = {
        crane.berth_id: crane
        for crane in state.cranes
    }

    outages = []

    for disruption in state.disruptions:
        crane = next(
            (
                c for c in state.cranes
                if c.id == disruption.resource_id
            ),
            None,
        )

        if (
            crane
            and disruption.status in ("active", "scheduled")
            and disruption.end_time_s > now
        ):
            outages.append({
                "crane_id": crane.id,
                "berth_id": crane.berth_id,
                "start_s": disruption.start_time_s,
                "end_s": disruption.end_time_s,
                "status": disruption.status,
            })

    result = {
        "revision": state.revision,
        "time_s": now,
        "horizon_s": now + HORIZON_S,
        "berths": [
            {
                "id": berth.id,
                "crane_id": (
                    cranes[berth.id].id
                    if berth.id in cranes
                    else None
                ),
            }
            for berth in state.berths
        ],
        "vessels": [
            {
                "id": v.id,
                "name": v.name,
                "arrival_time_s": v.arrival_time_s,
            }
            for v in candidates
        ],
        "current_slots": baseline["slots"],
        "current_active_jobs_moved": baseline["active_jobs_moved"],
        "outages": outages,
        "selected": None,
        "alternatives": [],
        "recommended_berth": None,
    }

    if not selected:
        return result

    cargo = remaining_cargo(state, selected.id)

    modes = sorted({
        str(c.transport_mode).title()
        for c in cargo
    })

    route = " / ".join(modes) or "—"

    current = baseline["jobs"].get(selected.id)

    result["selected"] = {
        "id": selected.id,
        "name": selected.name,
        "arrival_time_s": selected.arrival_time_s,
        "moves": len(cargo),
        "route": route,
        "current": current,
        "approved_berth": engine.planned_berths.get(selected.id),
    }

    alternatives = []

    for berth in state.berths:
        crane = cranes.get(berth.id)

        alternative = {
            "berth_id": berth.id,
            "crane_id": crane.id if crane else None,
            "start_s": None,
            "end_s": None,
            "wait_s": None,
            "route": route,
            "assessment": "",
            "can_approve": False,
            "active_preserved": False,
            "active_jobs_moved": 0,
            "slots": [],
            "resources": None,
        }

        if selected.length_m > berth.max_length_m:
            alternative["assessment"] = "Length limit exceeded"

        elif selected.draft_m > berth.max_draft_m:
            alternative["assessment"] = "Draft limit exceeded"

        elif crane is None:
            alternative["assessment"] = "No assigned crane"

        else:
            forecast = run_forecast(
                engine,
                selected.id,
                berth.id,
            )

            job = forecast["jobs"].get(selected.id)

            preserved = (
                forecast["active_routes"]
                == baseline["active_routes"]
            )

            alternative.update({
                "slots": forecast["slots"],
                "resources": forecast["resources"],
                "active_preserved": preserved,
                "active_jobs_moved": forecast["active_jobs_moved"],
            })

            if job:
                alternative.update({
                    "start_s": job["start_s"],
                    "end_s": job["end_s"],
                    "wait_s": max(
                        0,
                        job["start_s"] - selected.arrival_time_s,
                    ),
                })

            if not job:
                alternative["assessment"] = "No slot within 30 min"

            elif job["end_s"] is None:
                alternative["assessment"] = "Completion outside forecast"

            elif not preserved:
                alternative["assessment"] = "Changes active operations"

            else:
                alternative["can_approve"] = True

                alternative["assessment"] = (
                    "Current plan"
                    if current and current["berth_id"] == berth.id
                    else "Feasible alternative"
                )

        alternatives.append(alternative)

    alternatives.sort(
        key=lambda a: (
            not a["can_approve"],
            a["wait_s"] if a["wait_s"] is not None else float("inf"),
            a["end_s"] if a["end_s"] is not None else float("inf"),
            a["berth_id"],
        )
    )

    recommended = next(
        (a for a in alternatives if a["can_approve"]),
        None,
    )

    if recommended:
        result["recommended_berth"] = recommended["berth_id"]
        recommended["assessment"] = "Earliest feasible start"

    result["alternatives"] = alternatives

    return result
