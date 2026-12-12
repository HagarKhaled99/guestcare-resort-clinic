import guestCareMark from '../assets/guestcare-mark.png';
import './GuestCareLogo.css';

/**
 * The GuestCare logo, built from the emblem + real text, so it is sharp at every size and readable
 * on the day beach and the night beach (the old picture versions had a blurry white halo on dark backgrounds).
 *   tone: 'light' (dark text, for light backgrounds) | 'dark' (white text + emblem on a white tile, for dark ones)
 */
export default function GuestCareLogo({ tone = 'light', tagline = 'Far from home. Close to care.', className = '' }) {
  return (
    <div className={`gc-logo gc-logo-${tone} ${className}`} role="img" aria-label={`GuestCare – ${tagline}`}>
      <span className="gc-logo-mark"><img src={guestCareMark} alt="" /></span>
      <span className="gc-logo-text" aria-hidden="true">
        <span className="gc-logo-name"><span className="gc-logo-guest">Guest</span><span className="gc-logo-care">Care</span></span>
        <span className="gc-logo-tagline">{tagline}</span>
        <svg className="gc-logo-pulse" viewBox="0 0 200 12" preserveAspectRatio="none">
          <path d="M0 8H118l4-6 5 10 4-7 3 3H200" fill="none" stroke="currentColor" strokeWidth="1.6"
                strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </span>
    </div>
  );
}
