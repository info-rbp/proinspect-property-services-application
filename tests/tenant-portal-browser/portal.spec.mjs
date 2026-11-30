import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createServer } from "node:http";
import { openStore } from "../../apps/tenant-portal/store.mjs";
import { makeHandler } from "../../apps/tenant-portal/app.mjs";
test("mobile tenant and desktop admin share the authorised request lifecycle",async({browser})=>{
 const store=openStore();store.seed();
 let handler,origin;const server=createServer(async(req,res)=>{
  try{const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const request=new Request(origin+req.url,{method:req.method,headers:req.headers,body:["GET","HEAD"].includes(req.method)?undefined:Buffer.concat(chunks)});
   const response=await handler(request);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end("Request failed")}
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));origin="http://127.0.0.1:"+server.address().port;handler=makeHandler(store,origin);
 const tenantContext=await browser.newContext({viewport:{width:320,height:800}}),adminContext=await browser.newContext({viewport:{width:1440,height:900}});
 try{
  const tenant=await tenantContext.newPage(),admin=await adminContext.newPage();
  async function signIn(page,user){await page.goto(origin);await page.getByLabel("Invitation code").fill(store.invite(user));await page.getByRole("button",{name:"Sign in",exact:true}).click();}
  await signIn(tenant,"tenant-a");
  await expect(tenant.getByRole("heading",{name:"My Requests",exact:true})).toBeVisible();
  await expect.poll(()=>tenant.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await tenant.getByRole("link",{name:"+ New request",exact:true}).click();
  await tenant.getByLabel("Request type",{exact:true}).selectOption("Maintenance & repairs");
  await tenant.getByRole("button",{name:"Choose type"}).click();
  await tenant.getByLabel("Request subtype").selectOption("Plumbing");await tenant.getByLabel("Affected area").fill("Kitchen");
  await tenant.getByLabel("Subject (required)").fill("Leaking tap");await tenant.getByLabel("Description (required)").fill("Synthetic issue");
  await expect.poll(()=>tenant.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const axe=await new AxeBuilder({page:tenant}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(axe.violations.map(v=>v.id)).toEqual([]);
  await tenant.getByRole("button",{name:"Submit request",exact:true}).click();
  await expect(tenant.getByRole("heading",{name:"Leaking tap",exact:true})).toBeVisible();
  await signIn(admin,"admin-a");await expect(admin.getByRole("heading",{name:"Ticket inbox",exact:true})).toBeVisible();
  await admin.getByRole("link",{name:/Leaking tap/}).click();
  await admin.getByLabel("Status",{exact:true}).selectOption("In progress");await admin.getByLabel("Assigned to").selectOption("Maintenance team");await admin.getByRole("button",{name:"Save changes"}).click();
  await admin.getByLabel("Message visibility").selectOption("note");await admin.getByLabel("Add an update").fill("Private note");await admin.getByRole("button",{name:"Send update"}).click();
  await admin.getByLabel("Message visibility").selectOption("public");await admin.getByLabel("Add an update").fill("Public update");await admin.getByRole("button",{name:"Send update"}).click();
  await tenant.reload();await expect(tenant.getByText("In progress",{exact:true})).toBeVisible();await expect(tenant.getByText("Public update",{exact:true})).toBeVisible();await expect(tenant.getByText("Private note",{exact:true})).toHaveCount(0);
  await tenant.getByLabel("Add an update").fill("Tenant follow-up");await tenant.getByRole("button",{name:"Send update"}).click();
  await admin.reload();await expect(admin.getByText("Tenant follow-up",{exact:true})).toBeVisible();
  await admin.getByLabel("Status",{exact:true}).selectOption("Resolved");await admin.getByRole("button",{name:"Save changes"}).click();
  await tenant.reload();await expect(tenant.getByRole("heading",{name:"Has the issue been resolved?"})).toBeVisible();
  await tenant.getByLabel("Resolution response").selectOption("reopen");await tenant.getByLabel("Details (required to reopen)").fill("Still leaking");
  await tenant.getByRole("button",{name:"Send resolution response"}).click();
  await expect(tenant.getByText("Tenant reopened the request",{exact:true})).toBeVisible();
  await tenant.getByRole("link",{name:"My Tenancy",exact:true}).click();await expect(tenant.getByRole("heading",{name:"Inspections and appointments"})).toBeVisible();
  await expect.poll(()=>tenant.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await tenant.getByRole("link",{name:"Documents",exact:true}).click();await expect(tenant.getByText("Example tenancy information",{exact:true})).toBeVisible();
  await tenant.getByRole("link",{name:"Help Centre",exact:true}).click();await tenant.getByLabel("Search guidance").fill("bond");await tenant.getByRole("button",{name:"Search",exact:true}).click();
  await expect(tenant.getByText("Moving out and bond",{exact:true})).toBeVisible();
 }finally{await tenantContext.close();await adminContext.close();await new Promise(resolve=>server.close(resolve));store.close();}
});
