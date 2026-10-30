import { config } from "dotenv";
import { createEngineClient, EngineError } from "../src/server/request-understanding/engine/client";
async function main() {
  config({path:'.env.local',quiet:true});
  const settings={enabled:process.env.TALEPO_ANALYSIS_ENABLED==='true',endpoint:process.env.TALEPO_ANALYSIS_URL??'',token:process.env.TALEPO_ANALYSIS_TOKEN??''};
  if (!process.argv.includes('--live') && !process.argv.includes('--health')) {
    console.log(JSON.stringify({configured:Boolean(settings.endpoint&&settings.token.length>=32),enabled:settings.enabled,networkCalled:false}));return;
  }
  const client=createEngineClient(settings);
  console.log(JSON.stringify(process.argv.includes('--live') ? await client.checkConnection() : await client.health()));
}
main().catch(error=>{console.error(JSON.stringify({ok:false,code:error instanceof EngineError?error.code:'unavailable'}));process.exitCode=1;});
