// Configuration for @opennextjs/cloudflare
// Install `@opennextjs/cloudflare` & `wrangler` when deploying to Cloudflare Workers.
const config = {
  default: {
    override: {
      wrapper: "cloudflare-node",
      converter: "edge",
    },
  },
};

export default config;
