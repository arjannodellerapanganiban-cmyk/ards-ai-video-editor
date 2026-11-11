import { z } from "zod";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected a #RRGGBB colour");

export const brandKitSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** True while official ARDS assets have not been supplied yet. */
  isPlaceholder: z.boolean().default(false),
  colors: z.object({
    primary: hexColor,
    secondary: hexColor,
    accent: hexColor,
    text: hexColor,
  }),
  fonts: z.object({
    heading: z.string().min(1),
    body: z.string().min(1),
    captions: z.string().min(1),
  }),
  logo: z
    .object({
      /** Storage key or repository-relative path of the logo asset. */
      path: z.string().min(1),
      position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]),
      /** Logo width relative to frame width (0-1). */
      scale: z.number().gt(0).max(1),
      opacity: z.number().min(0).max(1),
    })
    .optional(),
  captionStyle: z.object({
    /** Font size as a fraction of frame height, so it scales across 9:16 and 16:9. */
    sizeRatio: z.number().gt(0).max(0.2),
    highlightColor: hexColor,
    uppercase: z.boolean(),
  }),
  introClip: z.string().optional(),
  outroClip: z.string().optional(),
});

export type BrandKit = z.infer<typeof brandKitSchema>;

/**
 * TEMPORARY placeholder branding. Replace with official ARDS assets
 * (logo, colours, fonts) once supplied. Uses fonts already installed
 * in the dev environment.
 */
export const PLACEHOLDER_BRAND_KIT: BrandKit = brandKitSchema.parse({
  id: "ards-placeholder",
  name: "ARDS Marketing (placeholder)",
  isPlaceholder: true,
  colors: {
    primary: "#0B5FFF",
    secondary: "#111827",
    accent: "#FFC531",
    text: "#FFFFFF",
  },
  fonts: { heading: "Inter", body: "Inter", captions: "Inter" },
  logo: {
    path: "assets/brand/placeholder/logo.svg",
    position: "top-right",
    scale: 0.18,
    opacity: 0.9,
  },
  captionStyle: { sizeRatio: 0.035, highlightColor: "#FFC531", uppercase: false },
});
