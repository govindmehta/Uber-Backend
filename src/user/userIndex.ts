import { userQueries } from "./userQueries";
import { userMutations } from "./userMutations";
import { userTypeDefs } from "./userTypeDefs";
import { userResolvers } from "./userResolvers";

export const User = {
    userTypeDefs,
    userQueries,
    userMutations,
    userResolvers,
}