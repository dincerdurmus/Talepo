import {cleanDetails} from "@/lib/inventory/stock-details";
import sharp from "sharp";

export async function listingFields(body: Record<string,unknown>, author:string, previous?:unknown,oldTerms?:unknown,oldDetails?:unknown) {
  const active = body.autoOffer === true;
  const days = Number(body.days);
  const price = Number(body.price);
  if (active && (!Number.isInteger(days) || days<1 || days>365 ||
      !/^\d{1,9}(\.\d{1,2})?$/.test(String(body.price)) || price<=0)) throw Error("terms");
  let photo = typeof previous==="string" ? previous : null;
  if(body.photo===null) photo=null;
  else if(body.photo!==undefined){
    const data=body.photo;
    if(typeof data!=="string" || data.length>4200000 || !/^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(data)) throw Error("photo");
    const image=sharp(Buffer.from(data.split(",")[1],"base64"),{limitInputPixels:24000000,failOn:"error"});
    const meta=await image.metadata();
    if(!["jpeg","png","webp"].includes(meta.format)|| (meta.pages??1)>1) throw Error("format");
    const bytes=await image.rotate().resize(900,900,{fit:"inside",withoutEnlargement:true}).webp({quality:78}).toBuffer();
    if(bytes.length>280000) throw Error("size");
    photo="data:image/webp;base64,"+bytes.toString("base64");
  }
  const singleScope=body.singleScope===true;
  const old=oldTerms as {singleScope?:boolean;author?:string;since?:number;cents?:number;days?:number}|null;
  const stockDetails=cleanDetails(body.details);
  const unchanged=!!old?.singleScope===singleScope&&old?.cents===Math.round(price*100)&&old.days===days&&
    JSON.stringify(cleanDetails(oldDetails))===JSON.stringify(stockDetails);
  const since=unchanged && old?.author===author && old.since ? old.since : Date.now();
  return {stockDetails,stockPhoto:photo,autoTerms:active?{singleScope,author,days,cents:Math.round(price*100),since}:null};
}
