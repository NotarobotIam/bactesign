declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    // Set by scripts/deploy-cloudflare.mjs from deploy/cloudflare.local.json.
    ACCESS_TEAM_DOMAIN?: string;
    ACCESS_AUD?: string;
  }
}
