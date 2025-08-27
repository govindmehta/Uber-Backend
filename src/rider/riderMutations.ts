export const riderMutations = `
    createRider(name: String!, latitude: Float!, longitude: Float!): Rider
    updateRiderLocation(riderId: ID!, latitude: Float!, longitude: Float!): Rider
    setRiderAvailability(riderId: ID!, available: Boolean!): Rider
`