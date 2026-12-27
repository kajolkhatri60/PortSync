from app.simulation.incident import create_incident_simulation
from app.services.recovery_sandbox import calculate_sandbox


def test_simulation_initialization():
    simulation = create_incident_simulation()

    state = simulation.snapshot()

    assert len(state.vessels) > 0
    assert len(state.containers) > 0
    assert len(state.berths) > 0
    assert len(state.cranes) > 0


def test_simulation_advances():
    simulation = create_incident_simulation()

    before = simulation.snapshot().time_s

    state = simulation.advance(60)

    assert state.time_s == before + 60


def test_recovery_comparison():
    result = calculate_sandbox(
        ["crane", "rail"],
        {"crane": 18, "rail": 20},
        "reassign_reroute",
    )

    baseline = result["without"]
    optimized = result["optimized"]

    assert len(baseline["frames"]) == 121
    assert len(optimized["frames"]) == 121

    for a, b in zip(
        baseline["frames"],
        optimized["frames"],
    ):
        assert a["time_s"] == b["time_s"]
        assert a["total"] == b["total"]


def test_analytics_consistency():
    result = calculate_sandbox(
        ["crane", "rail"],
        {"crane": 18, "rail": 20},
        "reassign_reroute",
    )

    for key in ("without", "optimized"):
        variant = result[key]

        series = variant["analytics"]["cargo_series"]

        assert len(series) == 4

        assert series[-1]["dispatched"] == (
            variant["frames"][-1]["dispatched"]
        )

        assert all(
            a["dispatched"] <= b["dispatched"]
            for a, b in zip(series, series[1:])
        )
