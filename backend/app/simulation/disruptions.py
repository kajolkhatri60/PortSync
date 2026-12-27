from app.models.domain import (
    Disruption,
    Crane,
    VesselStatus,
    ResourceStatus,
    TerminalState,
    Truck,
    Train,
)


def find_resource(state, resource_id):
    for resource in [
        *state.cranes,
        *state.trucks,
        *state.trains,
    ]:
        if resource.id == resource_id:
            return resource

    raise ValueError(f"Unknown resource: {resource_id}")


def schedule_disruption(
    state: TerminalState,
    resource_id: str,
    duration_s: int,
    tick_seconds: int = 30,
):
    resource = find_resource(state, resource_id)

    if duration_s < tick_seconds or duration_s % tick_seconds:
        raise ValueError("Invalid disruption duration")

    if any(
        d.resource_id == resource_id
        and d.status != "resolved"
        for d in state.disruptions
    ):
        raise ValueError("Resource already has a disruption")

    if isinstance(resource, Train) and resource.arrived_at_s is not None:
        raise ValueError("Train has already completed its journey")

    if resource.status not in (
        ResourceStatus.AVAILABLE,
        ResourceStatus.OPERATING,
    ):
        raise ValueError("Resource is already unavailable")

    disruption = Disruption(
        id=f"DIS-{len(state.disruptions) + 1:04d}",
        resource_id=resource_id,
        start_time_s=state.time_s + tick_seconds,
        end_time_s=state.time_s + tick_seconds + duration_s,
    )

    state.disruptions.append(disruption)
    state.revision += 1

    return disruption


def process_disruptions(state, emit, tick_seconds):
    for disruption in state.disruptions:
        if disruption.status == "resolved":
            continue

        resource = find_resource(state, disruption.resource_id)

        if (
            disruption.status == "scheduled"
            and state.time_s >= disruption.start_time_s
        ):
            disruption.previous_status = resource.status
            disruption.status = "active"

            resource.status = ResourceStatus.OUT_OF_SERVICE

            emit(
                "disruption_started",
                resource.id,
                f"{resource.id} is out of service",
            )

        if disruption.status != "active":
            continue

        if state.time_s >= disruption.end_time_s:
            resource.status = disruption.previous_status
            if (
                isinstance(resource, Crane)
                and resource.status == ResourceStatus.OPERATING
                and not any(
                    v.assigned_berth_id == resource.berth_id
                    and v.status == VesselStatus.UNLOADING
                    for v in state.vessels
                )
            ):
                resource.status = ResourceStatus.AVAILABLE

            disruption.status = "resolved" 

            emit(
                "disruption_resolved",
                resource.id,
                f"{resource.id} restored after disruption",
            )

            if isinstance(resource, Truck) and resource.task_due_s is not None:
                driver = next(
                    (d for d in state.drivers if d.id == resource.driver_id),
                    None,
                )

                remaining = max(0, resource.task_due_s - state.time_s)

                if resource.active_container_id:
                    remaining += 60

                if driver is None or driver.shift_remaining_s < remaining:
                    resource.status = ResourceStatus.RESTRICTED

                    emit(
                        "recovery_required",
                        resource.id,
                        f"{resource.id} requires a replacement driver",
                    )

            continue

        if isinstance(resource, Truck) and resource.task_due_s is not None:
            resource.task_due_s += tick_seconds

            if resource.task_started_s is not None:
                resource.task_started_s += tick_seconds

        if (
            isinstance(resource, Train)
            and resource.departed_at_s is not None
            and resource.arrived_at_s is None
        ):
            resource.delay_s += tick_seconds
