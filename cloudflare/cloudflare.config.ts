// Cloudflare CLI (cf) configuration for Kickoff Hub Friends & Voting Signaling
export default {
  name: "kickoff-hub",
  main: "./worker.js",
  compatibilityDate: "2026-12-03",
  durableObjects: {
    bindings: [
      {
        name: "KICKOFF_HUB",
        className: "KickoffHubDO",
      },
    ],
  },
  migrations: [
    {
      tag: "v1",
      newSqliteClasses: ["KickoffHubDO"],
    },
  ],
};
