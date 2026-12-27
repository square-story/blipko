import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { sendWelcomeEmail } from "./lib/email";

export const { handlers, signIn, signOut, auth } = NextAuth({
  adapter: {
    ...PrismaAdapter(prisma),
    async getSessionAndUser(sessionToken) {
      const record = await prisma.session.findUnique({
        where: {
          sessionToken,
          user: { control: { isNot: { suspended: true } } },
        },
        select: {
          userId: true,
          sessionToken: true,
          expires: true,
          user: {
            select: {
              id: true,
              email: true,
              name: true,
              emailVerified: true,
              image: true,
              isEarlyAdopter: true,
            },
          },
        },
      });
      if (!record?.user.email) return null;
      const { user, ...session } = record;
      return { session, user: { ...user, email: record.user.email } };
    },
  },
  providers: [Google],
  callbacks: {
    async signIn({ user }) {
      if (!user.email) return false;
      const account = await prisma.user.findUnique({
        where: { email: user.email },
        select: { control: { select: { suspended: true } } },
      });
      return !account?.control?.suspended;
    },
    async session({ session, user }) {
      // Return only display identity. The database session also contains the bearer token.
      return {
        expires: session.expires,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          isEarlyAdopter: user.isEarlyAdopter ?? false,
        },
      };
    },
  },
  events: {
    async signIn({ user, isNewUser }) {
      if (isNewUser && user.email && user.name) {
        await sendWelcomeEmail(user.email, user.name);
      }
    },
  },
});
