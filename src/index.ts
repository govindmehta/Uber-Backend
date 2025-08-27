import express from "express";
import http from "http";
import cors from "cors";
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { WebSocketServer } from "ws";
import { useServer } from "graphql-ws/use/ws";
import { PubSub } from "graphql-subscriptions";

// Import your modules
import { User } from "./user/userIndex";
import { Rider } from "./rider/riderIndex";

export const pubsub = new PubSub();

const typeDefs = `
  ${User.userTypeDefs}
  ${Rider.riderTypeDefs}

  type Query {
    hello: String
    ${User.userQueries}
    ${Rider.riderQueries}
  }

  type Mutation {
    ${User.userMutations}
    ${Rider.riderMutations}
  }
   type RiderLocationUpdate {
    riderId: ID!
    latitude: Float!
    longitude: Float!
    straightLineDistanceKm: Float!
    drivingDistanceMeters: Float
    etaSeconds: Int
  }
  type Subscription {
    riderLocationUpdated(riderId: ID!, userId: ID!): RiderLocationUpdate
  }
`;

const resolvers = {
  Query: {
    hello: () => "Hello, world!",
    ...User.userResolvers.Query,
    ...Rider.riderResolvers.Query,
  },
  Mutation: {
    ...User.userResolvers.Mutation,
    ...Rider.riderResolvers.Mutation,
  },
  Subscription: {
    ...Rider.riderResolvers.Subscription,
  }
};

async function createApolloServer() {
  const app = express();
  const httpServer = http.createServer(app);

  const schema = makeExecutableSchema({ typeDefs, resolvers });

  // Serve static files
  app.use(express.static('public'));

  // WebSocket server for Subscriptions
  const wsServer = new WebSocketServer({
    server: httpServer,
    path: "/graphql",
  });

  const serverCleanup = useServer(
    {
      schema,
      context: async (ctx: any) => {
        const token = ctx.connectionParams?.authentication || null;
        return { pubsub, token };
      },
    },
    wsServer
  );

  const server = new ApolloServer({
    schema,
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer }),
      {
        async serverWillStart() {
          return {
            async drainServer() {
              await serverCleanup.dispose();
            },
          };
        },
      },
    ],
  });

  await server.start();

  app.use(
    "/graphql",
    express.json(),
    expressMiddleware(server, {
      context: async () => ({ pubsub }),
    })
  );

  const PORT = 3000;
  httpServer.listen(PORT, () => {
    console.log(`🚀 Server ready at http://localhost:${PORT}/graphql`);
    console.log(`📱 Frontend available at http://localhost:${PORT}`);
    console.log(`📡 Subscriptions ready at ws://localhost:${PORT}/graphql`);
  });
}

await createApolloServer();