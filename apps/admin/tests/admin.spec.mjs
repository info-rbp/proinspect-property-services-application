import {test,expect} from '@playwright/test';
import {createAdminServer} from '../server/index.mjs';
import {readConfig} from '../server/config.mjs';
let server,origin;
test.beforeAll(async()=>{server=createAdminServer(readConfig({APP_ENV:'local'}));await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port});
test.afterAll(async()=>{await new Promise(r=>server.close(r))});
test('staff inbox and confidential note separation',async({page})=>{
 await page.goto(origin);await expect(page.getByRole('heading',{name:'Today',exact:true})).toBeVisible();
 await page.getByRole('navigation').getByRole('button',{name:/Inbox/}).click();
 await page.getByRole('button',{name:/Kitchen tap leaking/}).click();
 await page.getByLabel('Communication type').selectOption('note');
 await page.getByLabel('Message',{exact:true}).fill('Sample private note');
 await page.getByRole('button',{name:'Record demo update'}).click();
 await expect(page.getByText('Sample private note',{exact:true})).toBeVisible();
 await page.getByText('Customer-visible conversation preview',{exact:true}).click();
 await expect(page.locator('details').getByText('Sample private note')).toHaveCount(0);
 await page.getByLabel('Demonstration role').selectOption('qa');
 await expect(page.getByRole('navigation').getByRole('button',{name:/Inbox/})).toHaveCount(0);
});
test('mobile navigation and layout',async({page})=>{
 await page.setViewportSize({width:320,height:800});await page.goto(origin);
 await expect(page.getByRole('heading',{name:'Today',exact:true})).toBeVisible();
 await page.getByRole('navigation').getByRole('button',{name:/Inbox/}).click();
 await page.getByRole('button',{name:/Kitchen tap leaking/}).click();
 await expect(page.getByRole('heading',{name:'Ticket details'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
});
