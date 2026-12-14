import { useLocation } from 'react-router';
import { V2_LAUNCH_PAGES, V2_LAUNCH_PRIMARY, v2LaunchChildren } from '../../../../packages/marketing/public-sitemap-v2';
import { editorialFor } from '../../../../packages/marketing/v2-editorial';
import { ServiceSection, ServiceTiles } from './service-page';
import type { ServiceIconName } from './service-page';
const icons:Record<string,ServiceIconName>={'PT05-A':'tools','PT05-B':'calendar','PT05-C':'building','PT06-C':'report','PT07-A':'message','PT07-B':'home','PT03-B':'home','PT06-B':'calendar','PT04-A':'tools','PT04-B':'building','PT02-A':'building','PT03-C':'report'};
const descriptions:Record<string,string>={
 '2.2':'Explore incoming, routine, follow-up and outgoing inspection records.',
 '2.3':'Explore advertised inspections, private viewings, photography and marketing support.',
 '2.4':'Explore application, tenancy agreement and move-in support.',
 '2.5':'Discuss maintenance attendance, approved works and supporting records.',
 '2.6':'Explore keys, authorised access and property attendance.',
 '2.7':'Prepare for vacate and document the property condition.',
 '2.8':'Explore administrative support and records for security bonds.',
 '2.10':'Discuss eviction support, referrals and abandoned goods within lawful authority.',
 '4.2':'Explore shared living, property suitability and ongoing support.',
 '4.3':'Explore flexible working spaces and potential shared facilities.',
 '7.7':'Tell us about your modular project and request an initial discussion.',
 '9.1':'Browse published properties and filter by the type of space you need.',
 '9.2':'Open an advertised listing for its details and available next steps.',
 '10.7':'Review existing subscription terms and their approval status.',
 '11.1':'Learn what ProInspect does, who we support and where we operate.',
 '11.2':'Find guidance organised by service and customer needs.',
 '11.3':'Explore property guides and resources across the service divisions.',
 '11.5':'Contact us about your property or request a discovery call.',
 '11.5.1':'Choose an available enquiry channel to discuss your requirements.'
};
/** The owner sitemap is the authoritative source for every immediate child.
 * Primary directories follow their hero; supporting existing pages keep their
 * original content and show their exact immediate children after it. */
export function V2LandingLinks({placement}:{placement:'after-hero'|'after-content'}){
 const pathname=useLocation().pathname.replace(/\/+$/,'')||'/';
 const primary=V2_LAUNCH_PRIMARY.find(p=>p.href===pathname);
 if(placement==='after-hero'&&!primary||placement==='after-content'&&primary)return null;
 const page=primary??V2_LAUNCH_PAGES.find(p=>p.mode==='existing'&&p.href===pathname&&v2LaunchChildren(p.ref).length>0);
 if(!page)return null;
 const children=v2LaunchChildren(page.ref);
 if(!children.length)return null;
 return <div data-sitemap-section={page.ref}><ServiceSection id={'section-'+page.ref.replaceAll('.','-')} eyebrow={page.title} title={'Explore '+page.title} neutral>
 <ServiceTiles items={children.map(p=>({title:p.title,copy:editorialFor(p)?.lead??descriptions[p.ref]??('Find guidance about '+p.title.toLowerCase()+' and the relevant next steps.'),href:p.href,action:'Explore '+p.title,icon:icons[p.type]??'report'}))}/>
 </ServiceSection></div>;
}
