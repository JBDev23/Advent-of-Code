import type { MetadataRoute } from "next";
import { getAllChallenges2026 } from "@/lib/challenges";
import { getAbsoluteUrl, SITE_LAST_MODIFIED } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const challenges = getAllChallenges2026();

  const challengeEntries: MetadataRoute.Sitemap = challenges.map(
    (challenge) => ({
      url: getAbsoluteUrl(`/2026/${challenge.slug}`),
      lastModified: SITE_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.8,
    }),
  );

  return [
    {
      url: getAbsoluteUrl("/2026"),
      lastModified: SITE_LAST_MODIFIED,
      changeFrequency: "weekly",
      priority: 1,
    },
    ...challengeEntries,
    {
      url: getAbsoluteUrl("/legal"),
      lastModified: SITE_LAST_MODIFIED,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
