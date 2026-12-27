from collections import Counter

from app.simulation.engine import TerminalSimulation
from app.simulation.disruptions import schedule_disruption
from app.services.analytics import calculate_metrics


def replay_frame(state):
    return {
        "time_s": state.time_s,
        "vessels": [
            {
                "id": v.id,
                "status": v.status,
                "berth_id": v.assigned_berth_id,
                "target_berth_id": v.reberth_target_id,
                "transfer_due_s": v.reberth_due_s,
            }
            for v in state.vessels
        ],
        "cranes": [
            {"id": c.id, "status": c.status}
            for c in state.cranes
        ],
        "trucks": [
            {
                "id": t.id,
                "status": t.status,
                "location": t.location,
                "container_id": t.active_container_id,
            }
            for t in state.trucks
        ],
        "cargo_locations": dict(
            Counter(c.location_type for c in state.containers)
        ),
    }


def run_scenario(resource_id, duration_s, horizon_s, recovery):
    sim = TerminalSimulation()
    sim.state.recovery_enabled = recovery

    schedule_disruption(
        sim.state,
        resource_id,
        duration_s,
        sim.TICK_SECONDS,
    )

    frames = [replay_frame(sim.state)]

    for _ in range(horizon_s // sim.TICK_SECONDS):
        state = sim.advance(sim.TICK_SECONDS)
        frames.append(replay_frame(state))

    state = sim.snapshot()

    return {
        "metrics": calculate_metrics(state),
        "frames": frames,
        "events": [e.model_dump(mode="json") for e in state.events],
    }


def compare_scenarios(resource_id, duration_s, horizon_s):
    baseline = run_scenario(
        resource_id, duration_s, horizon_s, False
    )

    optimized = run_scenario(
        resource_id, duration_s, horizon_s, True
    )

    baseline_vessels = {
        v["id"]: v for v in baseline["metrics"]["vessels"]
    }

    vessel_comparison = []

    for vessel in optimized["metrics"]["vessels"]:
        previous = baseline_vessels[vessel["id"]]

        before = previous["departed_at_s"]
        after = vessel["departed_at_s"]

        vessel_comparison.append({
            "id": vessel["id"],
            "name": vessel["name"],
            "baseline_departure_s": before,
            "optimized_departure_s": after,
            "time_saved_s": (
                before - after
                if before is not None and after is not None
                else None
            ),
        })

    return {
        "scenario": {
            "resource_id": resource_id,
            "duration_s": duration_s,
            "horizon_s": horizon_s,
        },
        "baseline": baseline,
        "optimized": optimized,
        "vessel_comparison": vessel_comparison,
    }
