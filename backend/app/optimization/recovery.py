from math import ceil

from ortools.sat.python import cp_model

from app.models.domain import ResourceStatus, VesselStatus

TRANSFER_S = 90
MIN_SAVING_S = 60


def complete_transfers(state, emit):
    berths = {b.id: b for b in state.berths}
    cranes = {c.berth_id: c for c in state.cranes}

    for vessel in state.vessels:
        if vessel.status != VesselStatus.REBERTHING:
            continue

        if state.time_s < vessel.reberth_due_s:
            continue

        old_berth = berths[vessel.assigned_berth_id]
        new_berth = berths[vessel.reberth_target_id]

        old_crane = cranes[old_berth.id]
        new_crane = cranes[new_berth.id]

        if new_crane.status != ResourceStatus.RESERVED:
            continue

        old_berth.status = ResourceStatus.AVAILABLE

        if old_crane.status == ResourceStatus.OPERATING:
            old_crane.status = ResourceStatus.AVAILABLE

        new_berth.status = ResourceStatus.OPERATING
        new_crane.status = ResourceStatus.OPERATING

        vessel.assigned_berth_id = new_berth.id
        vessel.reberth_target_id = None
        vessel.reberth_due_s = None
        vessel.status = VesselStatus.UNLOADING

        emit(
            "recovery_completed",
            vessel.id,
            f"{vessel.name} resumed unloading at {new_berth.id}",
        )


def build_candidates(state):
    cranes = {c.berth_id: c for c in state.cranes}

    failures = {
        d.resource_id: d
        for d in state.disruptions
        if d.status == "active"
    }

    candidates = []

    for vessel in state.vessels:
        if vessel.status != VesselStatus.UNLOADING:
            continue

        crane = cranes.get(vessel.assigned_berth_id)

        if crane is None or crane.id not in failures:
            continue

        remaining = sum(
            1 for c in state.containers
            if c.vessel_id == vessel.id
            and c.location_type == "vessel"
        )

        if remaining == 0:
            continue

        repair_s = max(
            0,
            failures[crane.id].end_time_s - state.time_s,
        )

        wait_s = repair_s + ceil(
            remaining * 3600 / crane.moves_per_hour
        )

        for berth in state.berths:
            replacement = cranes.get(berth.id)

            if berth.status != ResourceStatus.AVAILABLE:
                continue

            if replacement is None:
                continue

            if replacement.status != ResourceStatus.AVAILABLE:
                continue

            if vessel.length_m > berth.max_length_m:
                continue

            if vessel.draft_m > berth.max_draft_m:
                continue

            move_s = TRANSFER_S + ceil(
                remaining * 3600 / replacement.moves_per_hour
            )

            saving = wait_s - move_s

            if saving < MIN_SAVING_S:
                continue

            candidates.append(
                (vessel, berth, replacement, saving)
            )

    return candidates


def process_recovery(state, emit):
    complete_transfers(state, emit)

    if not state.recovery_enabled:
        return

    candidates = build_candidates(state)

    if not candidates:
        return

    model = cp_model.CpModel()

    choices = [
        model.new_bool_var(f"assignment_{i}")
        for i in range(len(candidates))
    ]

    for vessel_id in {c[0].id for c in candidates}:
        model.add(
            sum(
                choices[i]
                for i, c in enumerate(candidates)
                if c[0].id == vessel_id
            ) <= 1
        )

    for berth_id in {c[1].id for c in candidates}:
        model.add(
            sum(
                choices[i]
                for i, c in enumerate(candidates)
                if c[1].id == berth_id
            ) <= 1
        )

    model.maximize(
        sum(
            choices[i] * c[3] * int(c[0].priority)
            for i, c in enumerate(candidates)
        )
    )

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 0.2
    solver.parameters.num_search_workers = 1

    status = solver.solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return

    for i, (vessel, berth, crane, saving) in enumerate(candidates):
        if not solver.value(choices[i]):
            continue

        berth.status = ResourceStatus.RESERVED
        crane.status = ResourceStatus.RESERVED

        vessel.status = VesselStatus.REBERTHING
        vessel.reberth_target_id = berth.id
        vessel.reberth_due_s = state.time_s + TRANSFER_S

        emit(
            "recovery_started",
            vessel.id,
            f"Reallocating {vessel.name} to {berth.id}; "
            f"estimated saving {saving} seconds",
        )
