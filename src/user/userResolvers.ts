import prisma from "../lib/prisma";
import { getDistanceFromLatLonInKm } from "../utils/distance";

export const userResolvers = {
    Query: {
        // Get user with rides + current ride
        getUser: async (_: any, { id }: { id: string }) => {
            return prisma.user.findUnique({
                where: { id },
                include: {
                    currentRide: { include: { rider: true } },
                    rides: { include: { rider: true } },
                },
            });
        },

        // Get all users
        getUsers: async () => {
            return prisma.user.findMany({
                include: {
                    currentRide: { include: { rider: true } },
                    rides: { include: { rider: true } },
                },
            });
        },

        // Find available riders near user (within 2km)
        getAvailableRiders: async (_: any, { userId }: { userId: string }) => {
            const user = await prisma.user.findUnique({ where: { id: userId } });
            if (!user) throw new Error("User not found");

            const riders = await prisma.rider.findMany({ where: { available: true } });

            return riders.filter(r =>
                getDistanceFromLatLonInKm(
                    user.latitude,
                    user.longitude,
                    r.latitude,
                    r.longitude
                ) <= 2
            );
        },
    },

    Mutation: {
        // Create user (with email uniqueness check)
        createUser: async (_: any, { name, email, latitude, longitude }: any) => {
            // Check if user with this email already exists
            const existingUser = await prisma.user.findUnique({
                where: { email },
            });

            if (existingUser) {
                // Update existing user's location and name
                return prisma.user.update({
                    where: { email },
                    data: { name, latitude, longitude },
                });
            }

            // Create new user if email doesn't exist
            return prisma.user.create({
                data: { name, email, latitude, longitude },
            });
        },

        // Book a ride
        bookRide: async (_: any, { userId, riderId }: any) => {
            const ride = await prisma.ride.create({
                data: {
                    status: "ONGOING",
                    user: { connect: { id: userId } },
                    rider: { connect: { id: riderId } },
                },
                include: { rider: true, user: true },
            });

            await prisma.user.update({
                where: { id: userId },
                data: { currentRideId: ride.id },
            });

            return ride;
        },

        // Cancel ride
        cancelRide: async (_: any, { userId }: any) => {
            const user = await prisma.user.findUnique({ where: { id: userId } });
            if (!user?.currentRideId) throw new Error("No active ride");

            const ride = await prisma.ride.update({
                where: { id: user.currentRideId },
                data: { status: "CANCELLED" },
                include: { rider: true, user: true },
            });

            await prisma.user.update({
                where: { id: userId },
                data: { currentRideId: null },
            });

            return ride;
        },

        // Complete ride
        completeRide: async (_: any, { userId }: any) => {
            const user = await prisma.user.findUnique({ where: { id: userId } });
            if (!user?.currentRideId) throw new Error("No active ride");

            const ride = await prisma.ride.update({
                where: { id: user.currentRideId },
                data: { status: "COMPLETED" },
                include: { rider: true, user: true },
            });

            await prisma.user.update({
                where: { id: userId },
                data: { currentRideId: null },
            });

            return { ...ride, message: "Thank you for choosing us!" };
        },

        // Update user location
        updateUserLocation: async (_: any, { userId, latitude, longitude }: any) => {
            return prisma.user.update({
                where: { id: userId },
                data: { latitude, longitude },
            });
        },
    },
};
