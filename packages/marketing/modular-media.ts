/** Approved Vikal Modular public media. Exact source filenames observed on each
 * supplier design page on 30 November 2026. Local build assets are derived
 * from these files, never from customer or portal storage. */
export type VikalMediaAsset = {
  id: string;
  source: string;
  path: `/marketing-media/vikal/${string}.webp`;
  alt: string;
  caption: string;
  kind: 'design' | 'project' | 'plan';
};
type ModelMedia = { hero: VikalMediaAsset; gallery: readonly VikalMediaAsset[]; plans: readonly VikalMediaAsset[] };
const origin = 'https://www.vikalmodular.com.au/wp-content/uploads/';
function asset(id: string, file: string, alt: string, caption: string, kind: VikalMediaAsset['kind'] = 'design'): VikalMediaAsset {
  return {id, source: origin + file, path: `/marketing-media/vikal/${id}.webp`, alt, caption, kind};
}
const design = (id:string, file:string, model:string, caption:string) =>
  asset(id,file,model+' — '+caption,caption);
const plan = (id:string, file:string, model:string, caption='Published floor plan') =>
  asset(id,file,model+' — '+caption,caption,'plan');
const project = (id:string,file:string,caption:string) =>
  asset(id,file,'Vikal custom designed homes — '+caption,caption,'project');

const baronia = design('baronia-studio','2026/07/Show-Flat-Bed-down-Back-window.png','Baronia Display','Studio concept with fold-down bed');
const petunia = design('petunia-hero','2026/08/petunia.png','Petunia','Published exterior design');
const swan = design('swan-river-daisy-hero','2026/08/01-SRD-Header-image-EPS-Surfmist-no-cladding-Header-Image-scaled.png','Swan River Daisy','Published exterior design');
const iris = design('iris-retreat-hero','2026/06/Iris-Retreat-2.jpg','Iris Retreat','Published home design');
const grasslands = design('grasslands-hero','2026/06/Cover-Grasslands-with-more-front-decking-and-lighting.jpg','Grasslands','Published design with decking');
const banksia = design('banksia-hero','2026/08/Banksia-New-Gallery-1st-image-1-scaled.png','Banksia','Published exterior design');
const avon = design('avon-range-hero','2026/07/Avon-Range-new-Header-Image-1-scaled.png','Avon Range','Published exterior design');
const farmhouse = design('farmhouse-hero','2026/08/Farmhouse-No-Heka-Hoods-on-windows-Day-version.png','Farmhouse','Published daytime exterior design');
const custom = project('custom-home-1','2026/01/KBP_4885.webp','Supplier project example 1');

export const VIKAL_MODEL_MEDIA: Readonly<Record<string,ModelMedia>> = {
  '7.2.1': {hero:baronia,gallery:[baronia],plans:[]},
  '7.2.2': {hero:petunia,gallery:[
    petunia,
    design('petunia-cement-fibre','2026/08/02-Cement-Fibre-Sunset-image-scaled.png','Petunia','Fibre-cement exterior concept'),
    design('petunia-timber','2026/08/04-Petunia-Wooden-cladding-and-cement-fibre-concept-scaled.png','Petunia','Timber and fibre-cement cladding concept'),
    design('petunia-dark-timber','2026/08/07-Petunia-Darker-wood-brown-frames-and-roof-capping-has-been-used-in-concept-scaled.png','Petunia','Darker timber and brown frame concept'),
  ],plans:[
    plan('petunia-plan','2026/07/Petunia-Floor-Plan-scaled.jpg','Petunia'),
    plan('petunia-coloured-plan','2026/08/Petunia-2D-coloured-floor-plan-by-Jeff-scaled.jpg','Petunia','Coloured floor plan'),
  ]},
  '7.2.3': {hero:swan,gallery:[
    swan,
    design('swan-river-daisy-fibre-cement','2026/08/04-SRD-Header-Fibre-Cement-light-grey-scaled.png','Swan River Daisy','Light grey fibre-cement concept'),
    design('swan-river-daisy-stone','2026/08/02-SRD-EPS-and-White-quartx-stacker-stone-tiles-scaled.png','Swan River Daisy','White quartz stone concept'),
    design('swan-river-daisy-nightsky','2026/08/03-SRD-Nightsky-Colorbond-Concept-scaled.png','Swan River Daisy','Nightsky Colorbond concept'),
  ],plans:[
    plan('swan-river-daisy-plan','2026/07/Swan-River-Daisy-Floor-Plan-scaled.jpg','Swan River Daisy'),
    plan('swan-river-daisy-coloured-plan','2026/08/SRD-Basic-2D-Floor-plan-add-to-Gallery-scaled.png','Swan River Daisy','Alternative published plan view'),
  ]},
  '7.2.4': {hero:iris,gallery:[
    iris,
    design('iris-retreat-gallery-1','2026/08/Iris-Gallery-1st-Image-scaled.png','Iris Retreat','Exterior design variation'),
    design('iris-retreat-gallery-2','2026/08/Iris-Retreat-add-to-Gallery-scaled.png','Iris Retreat','Published design variation'),
    design('iris-retreat-gallery-3','2026/06/Iris-Retreat-1.jpg','Iris Retreat','Alternative home view'),
  ],plans:[plan('iris-retreat-plan','2026/07/Iris-Retreat-2D-Coloured-Floor-plan.png','Iris Retreat','Coloured floor plan')]},
  '7.2.5': {hero:grasslands,gallery:[
    grasslands,
    design('grasslands-gallery-1','2026/08/Grasslands-gallery-1st-Image-2-scaled.png','Grasslands','Published exterior design variation'),
  ],plans:[
    plan('grasslands-plan','2026/07/Grasslands-Floor-plan-Website-scaled.jpg','Grasslands'),
    plan('grasslands-coloured-plan','2026/08/Grasslands-2D-coloured-floor-plan.png','Grasslands','Coloured floor plan'),
  ]},
  '7.2.6': {hero:banksia,gallery:[
    banksia,
    design('banksia-gallery-1','2026/08/Banksia-add-to-Gallery-2nd-image-scaled.png','Banksia','Alternative exterior design'),
    design('banksia-gallery-2','2026/08/Banksia-add-to-gallery-concept-2-scaled.png','Banksia','Exterior design concept'),
  ],plans:[plan('banksia-plan','2026/07/Banksia-2D.png','Banksia')]},
  '7.2.7': {hero:avon,gallery:[
    avon,
    design('avon-range-gallery-1','2026/08/Avon-Range-gallery-1st-image-scaled.png','Avon Range','Alternative exterior design'),
    design('avon-range-rear','2026/06/Rear-image-Avon-Range_under_2MB.jpg','Avon Range','Rear exterior view'),
    design('avon-range-gallery-2','2026/08/Avon-Range-add-to-gallery-scaled.png','Avon Range','Published design variation'),
  ],plans:[
    plan('avon-range-plan','2026/07/Avon-Range-Floor-plan-Website-2-scaled.jpg','Avon Range'),
    plan('avon-range-2d-3d-plan','2026/07/Avon-Range-2D_3D.png','Avon Range','2D and 3D plan views'),
  ]},
  '7.2.8': {hero:farmhouse,gallery:[
    farmhouse,
    design('farmhouse-gallery-1','2026/08/Farmhouse-Less-Cattle-scaled.png','Farmhouse','Rural exterior concept'),
    design('farmhouse-sunset','2026/08/Farmhouse-No-Heka-Hood-on-Windows-or-Sheep-Sunset-time-Header-Image-scaled.png','Farmhouse','Sunset exterior concept'),
    design('farmhouse-gallery-2','2026/08/Farmhouse-emtpy-feild-scaled.png','Farmhouse','Alternative rural exterior concept'),
  ],plans:[plan('farmhouse-plan','2026/07/Farmhouse-Floorplan.png','Farmhouse')]},
  '7.2.9': {hero:custom,gallery:[
    custom,
    project('custom-home-2','2026/01/Outdoor-design.webp','Supplier project example 2'),
    project('custom-home-3','2026/01/IMG_0017-1.webp','Supplier project example 3'),
    project('custom-home-4','2026/01/IMG_0066.webp','Supplier project example 4'),
    project('custom-home-5','2026/01/DJI_0008.webp','Supplier project example 5'),
  ],plans:[]},
};
export const VIKAL_MEDIA_ASSETS = [...new Map(Object.values(VIKAL_MODEL_MEDIA).flatMap(m=>[m.hero,...m.gallery,...m.plans]).map(a=>[a.id,a])).values()];
export const VIKAL_LANDING_MEDIA = grasslands;
export const VIKAL_RENT_MEDIA = petunia;
export const VIKAL_MEDIA_CREDIT = 'Source: Vikal Modular · reproduced with permission';
