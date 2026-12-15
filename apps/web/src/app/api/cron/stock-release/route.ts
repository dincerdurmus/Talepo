import {NextResponse} from "next/server";
import {deliverDueStock} from "@/server/monetization/stock-signals";

export async function GET(request:Request){
  const secret=process.env.CRON_SECRET;
  if(!secret||request.headers.get("authorization")!=="Bearer "+secret)
    return NextResponse.json({ok:false},{status:401});
  try{
    return NextResponse.json({ok:true,...await deliverDueStock()});
  }catch{
    return NextResponse.json({ok:false},{status:500});
  }
}
