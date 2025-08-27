import { pubsub } from "..";
import prisma from "../lib/prisma";
import { getDistanceFromLatLonInKm } from "../utils/distance";
import { getDrivingDistanceAndETA } from "../utils/osrm";
export const riderResolvers = {
    Query: {
        // Get one rider with rides
        getRider: async (_: any, { id }: { id: string }) => {
            return prisma.rider.findUnique({
                where: { id },
                include: { rides: { include: { user: true } } },
            });
        },

        // Get all riders
        getAllRiders: async () => {
            return prisma.rider.findMany();
        },
    },

    Mutation: {
        // Create a rider
        createRider: async (_: any, { name, latitude, longitude }: any) => {
            return prisma.rider.create({
                data: { name, latitude, longitude, available: true },
            });
        },

        // Update rider location
        updateRiderLocation: async (_: any, { riderId, latitude, longitude }: any) => {
            const rider = await prisma.rider.update({
                where: { id: riderId },
                data: { latitude, longitude },
            });

            // ✅ publish to rider-specific topic
            await pubsub.publish(`RIDER_LOCATION_UPDATED_${rider.id}`, {
                riderLocationUpdated: rider, // raw rider goes as payload; we'll shape it in resolve()
            });

            return rider;
        },

        // Set rider availability
        setRiderAvailability: async (_: any, { riderId, available }: any) => {
            return prisma.rider.update({
                where: { id: riderId },
                data: { available },
            });
        },
    },
    Subscription: {
        riderLocationUpdated: {
            // per-rider channel
            subscribe: (_parent: any, { riderId }: { riderId: string }) =>
                pubsub.asyncIterableIterator([`RIDER_LOCATION_UPDATED_${riderId}`]),

            // shape payload per-subscriber (we have their userId here)
            resolve: async (
                payload: any,
                args: { userId: string; riderId: string }
            ) => {
                const rider = payload.riderLocationUpdated;
                const user = await prisma.user.findUnique({
                    where: { id: args.userId },
                    select: { latitude: true, longitude: true },
                });
                if (!user) {
                    throw new Error("User not found");
                }

                // cheap & instant straight-line distance
                const straightLineKm = getDistanceFromLatLonInKm(
                    user.latitude,
                    user.longitude,
                    rider.latitude,
                    rider.longitude
                );

                // optional: call OSRM for road distance + ETA.
                // You can rate-limit this later if needed.
                let driving = null;
                try {
                    driving = await getDrivingDistanceAndETA(
                        user.latitude,
                        user.longitude,
                        rider.latitude,
                        rider.longitude
                    );
                } catch {
                    // swallow errors and return null fields for driving data
                }

                return {
                    riderId: rider.id,
                    latitude: rider.latitude,
                    longitude: rider.longitude,
                    straightLineDistanceKm: Number(straightLineKm.toFixed(3)),
                    drivingDistanceMeters: driving?.distanceMeters ?? null,
                    etaSeconds: driving?.durationSeconds ?? null,
                };
            },
        },
    },
};
