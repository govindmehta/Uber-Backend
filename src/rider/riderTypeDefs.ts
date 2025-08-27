export const riderTypeDefs = `
  type Rider {
  id: ID!
  name: String!
  latitude: Float!
  longitude: Float!
  available: Boolean!
  rides: [Ride!]!
}
`