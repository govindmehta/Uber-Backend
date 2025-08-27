export const userQueries = `#QueriesForUser
     getUser(id: ID!): User
     getUsers: [User!]!
  getAvailableRiders(userId: ID!): [Rider!]!
`