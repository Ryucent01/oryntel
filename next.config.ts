import type { NextConfig } from "next";

const config: NextConfig = {
  ...(process.env.ORYNTEL_STATIC_PREVIEW === "1" ? { output: "export" } : {}),
};

export default config;
