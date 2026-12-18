export const jobUnits = ["adet", "tabaka", "metre", "kg", "bobin", "takım", "iş", "m²", "rulo", "paket"] as const;
export type JobUnit = typeof jobUnits[number];
export const operations = ["Mat selefon", "Parlak selefon", "Yaldız", "Gofre", "Kısmi lak", "Özel kesim", "Cep yapıştırma", "Otomatik taban", "Kapak provası", "Değişken baskı", "Hatta uygun sarım", "Montaj", "Tasarım", "Ciltleme", "Gıda temasına uygunluk"] as const;
export type Operation = typeof operations[number];
export type PrintJob = {
  productId: string;
  quantity: number;
  unit: JobUnit;
  city: string;
  days: number;
  allowPartner: boolean;
  operations: Operation[];
  smallestLot?: number;
};
export type PrintCapability = {
  productId: string;
  unit: JobUnit;
  min: number;
  max: number;
  minLot?: number;
  days: number;
  cities: string[];
  partner: boolean;
  operations: Operation[];
};
export type PrintProduct = {id:string; name:string; question:string; capability:string};
export type PrintGroup = {id:number; name:string; products:PrintProduct[]; questions:string[][]; branches:string[][]};
