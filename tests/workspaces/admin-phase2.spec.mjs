import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {fixtures} from './fixtures.mjs';
const origin=process.env.WORKSPACE_BROWSER_ORIGIN??'http://127.0.0.1:5191';

test('Phase 2 unified staff register, management pages and mobile access boundaries',async({browser})=>{
 const f=await fixtures(),contexts=[];
 try{
  await f.db.query('INSERT INTO foundation.access_administrators(account_id,global_authority) VALUES($1,true)',[f.staff.id]);
  await f.db.query('INSERT INTO foundation.access_scopes(administrator,property_id) VALUES($1,$2)',[f.staff.id,f.property]);
  const request=(await f.db.query("INSERT INTO portal.requests(property_id,tenancy_id,owner_id,source,kind,category,subject,priority) VALUES($1,$2,$3,'tenant','request','Maintenance & repairs','Phase 2 browser request','Urgent') RETURNING id",[f.property,f.tenancy,f.tenant.id])).rows[0];
  const customer=(await f.db.query("INSERT INTO foundation.customers(reference,name) VALUES($1,'Phase 2 browser customer') RETURNING id",[request.id])).rows[0];
  await f.db.query("INSERT INTO foundation.property_parties(property_id,customer_id,relationship,starts) VALUES($1,$2,'owner',CURRENT_DATE)",[f.property,customer.id]);
  const pageFor=async(u,width)=>{const c=await browser.newContext({viewport:{width,height:900}});contexts.push(c);await c.addCookies([{name:'pi_workspace',value:u.token,url:origin,httpOnly:true,sameSite:'Lax'}]);return c.newPage();};
  const page=await pageFor(f.staff,1280);
  await page.goto(origin+'/admin/requests/'+request.id);
  await expect(page.getByRole('heading',{name:'Operational control',exact:true})).toBeVisible();
  await page.getByLabel('Responsible staff').selectOption(f.staff.id);
  await page.getByRole('button',{name:'Save assignment'}).click();
  await expect(page.getByRole('heading',{name:'Phase 2 browser request'})).toBeVisible();
  await page.goto(origin+'/admin/requests?queue=mine');
  await expect(page.getByRole('link',{name:'Phase 2 browser request'})).toBeVisible();
  const mobile=await pageFor(f.staff,390);
  for(const [path,heading] of [['/admin','Today'],['/admin/requests','Ticket inbox'],['/admin/properties/'+f.property,'Example home'],['/admin/customers/'+customer.id,'Phase 2 browser customer'],['/admin/operations','Operational configuration'],['/admin/governance','Operational governance'],['/admin/exceptions','Operational exceptions'],['/admin/audit','Operational audit']]){
   const response=await mobile.goto(origin+path);expect(response.status(),path).toBe(200);
   await expect(mobile.locator('h1')).toContainText(heading);
   expect(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),path).toBe(true);
  }
  await mobile.goto(origin+'/admin/requests');
  const axe=await new AxeBuilder({page:mobile}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(axe.violations.map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([]);
  const assessor=await pageFor(f.reviewer,390);await assessor.goto(origin+'/admin/enquiries');
  await expect(assessor.getByRole('heading',{name:'Prospective enquiries'})).toBeVisible();
  const tenant=await pageFor(f.tenant,390);
  expect((await tenant.goto(origin+'/admin/governance')).status()).toBe(404);
  await tenant.goto(origin+'/tenant/requests/'+request.id);
  await expect(tenant.getByText('Operational control',{exact:true})).toHaveCount(0);
 }finally{await Promise.all(contexts.map(c=>c.close()));await f.db.end();}
});
