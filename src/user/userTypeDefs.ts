export const userTypeDefs = `
  type User {
  id: ID!
  name: String!
  email: String!
  latitude: Float!
  longitude: Float!
  currentRide: Ride
  rides: [Ride!]!
}
type CompleteRideResponse {
  id: ID!
  status: String!
  message: String!
}
type Ride {
  id: ID!
  status: String!
  rider: Rider
  user: User
}
`