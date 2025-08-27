export const userMutations = `
createUser(name: String!, email: String!, latitude: Float!, longitude: Float!): User
  bookRide(userId: ID!, riderId: ID!): Ride
  cancelRide(userId: ID!): Ride
  completeRide(userId: ID!): Ride
  updateUserLocation(userId: ID!, latitude: Float!, longitude: Float!): User
`