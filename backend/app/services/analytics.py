from app.models.domain import (
    TerminalState,
    VesselStatus,
    ResourceStatus,
    TransportMode,
)


def average(values):
    return round(sum(values) / len(values), 2) if values else None


def calculate_metrics(state: TerminalState):
    berth_times = {}
    departure_times = {}

    for event in state.events:
        if event.event_type == "berth_allocated":
            berth_times.setdefault(event.resource_id, event.time_s)

        elif event.event_type == "vessel_departed":
            departure_times[event.resource_id] = event.time_s

    vessel_metrics = []

    for vessel in state.vessels:
        berthed = berth_times.get(vessel.id)
        departed = departure_times.get(vessel.id)

        # Demo vessels already berthed at simulation start.
        if (
            berthed is None
            and vessel.arrival_time_s == 0
            and vessel.status in (
                VesselStatus.BERTHED,
                VesselStatus.UNLOADING,
                VesselStatus.REBERTHING,
                VesselStatus.DEPARTED,
            )
        ):
            berthed = 0

        vessel_metrics.append({
            "id": vessel.id,
            "name": vessel.name,
            "status": vessel.status,
            "arrival_time_s": vessel.arrival_time_s,
            "berthed_at_s": berthed,
            "departed_at_s": departed,
            "waiting_s": (
                berthed - vessel.arrival_time_s
                if berthed is not None else None
            ),
            "berth_elapsed_s": (
                departed - berthed
                if departed is not None and berthed is not None
                else None
            ),
        })

    berth_durations = [
        v["berth_elapsed_s"]
        for v in vessel_metrics
        if v["berth_elapsed_s"] is not None
    ]

    waiting_durations = [
        v["waiting_s"]
        for v in vessel_metrics
        if v["waiting_s"] is not None
    ]

    dispatched = [
        c for c in state.containers
        if c.location_type == "dispatched"
    ]

    occupied = {
        v.assigned_berth_id
        for v in state.vessels
        if v.status in (
            VesselStatus.BERTHED,
            VesselStatus.UNLOADING,
            VesselStatus.REBERTHING,
        )
        and v.assigned_berth_id
    }

    yards = []

    for yard in state.yards:
        used = sum(
            c.size_teu for c in state.containers
            if c.location_type == "yard"
            and c.location_id == yard.id
        )

        yards.append({
            "id": yard.id,
            "name": yard.name,
            "used_teu": used,
            "capacity_teu": yard.capacity_teu,
            "utilization_percent": round(
                used / yard.capacity_teu * 100, 2
            ),
        })

    return {
        "time_s": state.time_s,
        "vessels_total": len(state.vessels),
        "vessels_departed": len(departure_times),
        "vessels_waiting": sum(
            v.status == VesselStatus.WAITING
            for v in state.vessels
        ),
        "avg_berth_elapsed_s": average(berth_durations),
        "avg_waiting_s": average(waiting_durations),
        "completed_within_7_min": sum(
            duration <= 420 for duration in berth_durations
        ),
        "berths_total": len(state.berths),
        "berths_occupied": len(occupied),
        "berths_reserved": sum(
            b.status == ResourceStatus.RESERVED
            for b in state.berths
        ),
        "containers_total": len(state.containers),
        "containers_dispatched": len(dispatched),
        "containers_pending": len(state.containers) - len(dispatched),
        "dispatched_teu": sum(c.size_teu for c in dispatched),
        "road_dispatched": sum(
            c.transport_mode == TransportMode.ROAD
            for c in dispatched
        ),
        "rail_dispatched": sum(
            c.transport_mode == TransportMode.RAIL
            for c in dispatched
        ),
        "trucks_available": sum(
            t.status == ResourceStatus.AVAILABLE
            for t in state.trucks
        ),
        "active_disruptions": sum(
            d.status == "active" for d in state.disruptions
        ),
        "vessels": vessel_metrics,
        "yards": yards,
    }
