/**
 * Host scheduler entrypoint. Run once per minute on a single worker after deployment.
 * Required environment: TALEPO_BASE_URL (HTTPS origin only) and CRON_SECRET.
 * Example crontab: * * * * * cd /path/to/apps/web && /usr/bin/node scripts/stock-release.mjs
 * No live default. Set credentials in the hosting environment, never in the command.
 */
const base=process.env.TALEPO_BASE_URL;
const key=process.env.CRON_SECRET;
if(!key||!base||!base.startsWith("https://")||new URL(base).origin!==base.replace(/\/$/,"")){
  throw Error("Missing cron settings or invalid HTTPS origin");
}
try {
  const result=await fetch(new URL("/api/cron/stock-release",base),{
    headers:{Authorization:"Bearer "+key},redirect:"error",signal:AbortSignal.timeout(55000)
  });
  if(!result.ok)throw Error();
  const {ok,checked,sent}=await result.json();
  if(!ok)throw Error();
  console.log("stock-release",{checked,sent});
}catch{
  console.error("stock-release failed");
  process.exitCode=1;
}
