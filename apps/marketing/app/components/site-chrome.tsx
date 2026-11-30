import { V2_PRIMARY } from '../../../../packages/marketing/public-sitemap-v2';
import { Link, useLocation } from 'react-router';
import { activePublicCategory } from '../../../../packages/marketing/public-navigation';
/** Flat top-level navigation; descendants are discovered within their parent pages. */
export function MarketingHeader() {
 const {pathname}=useLocation(),active=activePublicCategory(pathname);
 return <div className="mkt-header-wrap"><div className="site-container"><header className="site-header mkt-site-header">
  <div className="mkt-header-identity">
   <Link className="brand mkt-brand" to="/" aria-label="ProInspect home" aria-current={pathname==='/'?'page':undefined}>ProInspect<span>PROPERTY SERVICES</span></Link>
   <div className="mkt-header-actions"><a className="mkt-account-entry" href="/account">My account</a><Link className="button mkt-header-book" to="/contact" aria-current={pathname==='/contact'?'page':undefined}>Contact Us</Link></div>
  </div>
  <div className="mkt-header-navigation"><nav className="site-links mkt-site-links pi-flat-nav" aria-label="Primary navigation">
   {V2_PRIMARY.map(item=><Link key={item.ref} to={item.href} aria-current={pathname.replace(/\/+$/,'')===item.href?'page':active===item.href?'location':undefined}>{item.title}</Link>)}
  </nav></div>
 </header></div></div>;
}
export function MarketingFooter() {
  return (
    <footer className="site-footer mkt-site-footer">
      <div className="site-container">
        <div className="mkt-footer-top pi-footer-compact">
          <div className="mkt-footer-intro">
            <Link className="brand inverse" to="/">
              ProInspect<span>PROPERTY SERVICES</span>
            </Link>
            <p>
              Providing innovative property solutions and practical support across residential and
              commercial properties, shared spaces and building projects in Western Australia.
            </p>
          </div>
          <nav className="pi-footer-actions" aria-label="Footer navigation">
            <Link to="/help-centre">Help Centre</Link>
            <Link to="/about">About Us</Link>
            <Link to="/contact">Contact Us</Link>
            <a href="/onboarding">Start onboarding</a>
            <a href="/client">Client Portal</a>
            <a href="/tenant">Tenant Portal</a>
          </nav>
        </div>
        <div className="mkt-footer-bottom pi-footer-legal">
          <span>
            © {new Date().getFullYear()} ProInspect Property Services Pty Ltd · ABN 52 703 550 609 ·
            ACN 703 550 609
          </span>
        </div>
      </div>
    </footer>
  );
}
