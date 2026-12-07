"use client";

import React, { useId } from 'react';

/**
 * Custom Vector Brand Mark Icon for AbKharido
 * Crisp sapphire squircle + tapered white luxury tote + saffron express smile-arrow.
 */
export function BrandIcon({ size = 38, className = '' }) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const bgGradId = `abk-icon-bg-${uid}`;
  const saffronGradId = `abk-icon-saf-${uid}`;

  return (
    <div
      className={`brand-logo-icon-wrap ${className}`.trim()}
      style={{
        position: 'relative',
        width: `${size}px`,
        height: `${size}px`,
        flexShrink: 0,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{
          display: 'block',
          filter: 'drop-shadow(0 3px 8px rgba(37, 99, 235, 0.26))'
        }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgGradId} x1="4" y1="2" x2="40" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="52%" stopColor="#1D4ED8" />
            <stop offset="100%" stopColor="#1E3A8A" />
          </linearGradient>
          <linearGradient id={saffronGradId} x1="14" y1="21" x2="30" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FB923C" />
            <stop offset="50%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#EA580C" />
          </linearGradient>
        </defs>

        {/* Dimensional Sapphire Squircle */}
        <rect x="1" y="1" width="42" height="42" rx="12.5" fill={`url(#${bgGradId})`} />
        <rect
          x="1.6"
          y="1.6"
          width="40.8"
          height="40.8"
          rx="11.9"
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />

        {/* Subtle Top Specular Highlight */}
        <path
          d="M1 13.5C1 6.59644 6.59644 1 13.5 1H30.5C37.4036 1 43 6.59644 43 13.5V17.5C31 19.8 13 18.2 1 15.8V13.5Z"
          fill="#FFFFFF"
          fillOpacity="0.11"
        />

        {/* Luxury Shopping Tote Handle */}
        <path
          d="M16.8 15.2V11.8C16.8 8.928 19.128 6.6 22 6.6C24.872 6.6 27.2 8.928 27.2 11.8V15.2"
          stroke="#FFFFFF"
          strokeWidth="2.7"
          strokeLinecap="round"
        />

        {/* Solid Crisp White Tapered Shopping Bag Body */}
        <path
          d="M12.2 16.4C12.2 15.0745 13.2745 14 14.6 14H29.4C30.7255 14 31.8 15.0745 31.8 16.4L33.15 32.1C33.28 33.59 32.1 34.86 30.6 34.86H13.4C11.9 34.86 10.72 33.59 10.85 32.1L12.2 16.4Z"
          fill="#FFFFFF"
        />

        {/* Bag Handle Grommet Dots */}
        <circle cx="16.8" cy="17.3" r="1.25" fill="#1D4ED8" />
        <circle cx="27.2" cy="17.3" r="1.25" fill="#1D4ED8" />

        {/* Express Saffron Smile-Arrow Emblem */}
        <path
          d="M15.2 24.3C18.2 28.3 23.6 28.6 28.1 23.2"
          stroke={`url(#${saffronGradId})`}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M24.7 22.7H28.6V26.6"
          stroke={`url(#${saffronGradId})`}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Subtle Golden Spark Star */}
        <path
          d="M35.2 6.8L35.85 8.75L37.8 9.4L35.85 10.05L35.2 12L34.55 10.05L32.6 9.4L34.55 8.75L35.2 6.8Z"
          fill="#FDE047"
        />
      </svg>
    </div>
  );
}

/**
 * Bespoke Typographic Wordmark + Custom Brand Icon for AbKharido
 * Designed directly from geometric display typography with an integrated
 * tapered saffron smile-arrow swoosh and vibrant accent dot.
 */
export default function BrandLogo({ variant = 'light', size = 'md', showTagline = false }) {
  const isDark = variant === 'dark';
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const swooshGradId = `abk-swoosh-${uid}`;

  const iconPx = size === 'sm' ? 30 : size === 'lg' ? 42 : 38;
  const wordSize = size === 'sm' ? '18.5px' : size === 'lg' ? '26px' : '22.5px';
  const swooshWidth = size === 'sm' ? 92 : size === 'lg' ? 132 : 114;
  const swooshHeight = size === 'sm' ? 8 : size === 'lg' ? 11 : 9.5;

  return (
    <div
      className={`brand-logo-root brand-logo-${size} brand-logo-${variant}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '9px',
        textDecoration: 'none',
        userSelect: 'none',
        lineHeight: 1
      }}
    >
      {/* Custom Created Brand Icon */}
      <BrandIcon size={iconPx} />

      {/* Custom Text-Based Logo Wordmark */}
      <div
        className="brand-wordmark logo-text"
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          justifyContent: 'center',
          position: 'relative'
        }}
      >
        <div
          className="brand-wordmark-row"
          style={{
            display: 'inline-flex',
            alignItems: 'baseline',
            fontFamily: "'Outfit', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
            fontSize: wordSize,
            fontWeight: 900,
            letterSpacing: '-0.04em',
            lineHeight: 1
          }}
        >
          <span
            style={{
              color: isDark ? '#60A5FA' : '#2563EB',
              fontWeight: 900
            }}
          >
            Ab
          </span>
          <span
            style={{
              color: isDark ? '#FFFFFF' : '#0F172A',
              fontWeight: 900
            }}
          >
            Kharido
          </span>
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: '0.21em',
              height: '0.21em',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #FB923C 0%, #EA580C 100%)',
              marginLeft: '1.5px',
              transform: 'translateY(-0.04em)',
              flexShrink: 0
            }}
          />
        </div>

        {/* Integrated Calligraphic Smile-Arrow Swoosh Under the Text */}
        <svg
          className="brand-logo-swoosh"
          width={swooshWidth}
          height={swooshHeight}
          viewBox="0 0 140 13"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          style={{
            display: 'block',
            marginTop: '1px',
            marginLeft: '2px',
            overflow: 'visible'
          }}
        >
          <defs>
            <linearGradient id={swooshGradId} x1="8" y1="6" x2="134" y2="3" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB923C" />
              <stop offset="55%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>
          </defs>
          {/* Optically Tapered Smile Crescent */}
          <path
            d="M8 2.2C44 11.8 92 12.2 126.5 3.9L125.1 2.1C91 8.7 45 8.5 8 1.4Z"
            fill={`url(#${swooshGradId})`}
          />
          {/* Sculpted Dynamic Arrow Wing */}
          <path
            d="M120.8 0.9L132.8 1.9L126.9 9.4L125.3 4.1L120.8 0.9Z"
            fill={`url(#${swooshGradId})`}
          />
        </svg>

        {showTagline && (
          <span
            style={{
              fontSize: '8px',
              fontWeight: 800,
              color: isDark ? '#94A3B8' : '#64748B',
              letterSpacing: '1.2px',
              textTransform: 'uppercase',
              marginTop: '2px'
            }}
          >
            Bharat Ka Apna Store
          </span>
        )}
      </div>
    </div>
  );
}
