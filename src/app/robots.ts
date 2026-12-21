import type { MetadataRoute } from "next";

// Signed-in and account pages stay out of search; they also set robots noindex in their own metadata.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/inbox", "/api/", "/sell", "/saved", "/profile", "/welcome", "/login", "/signup", "/dashboard"],
    },
  };
}
