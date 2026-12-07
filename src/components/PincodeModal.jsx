import React, { useState, useEffect } from 'react';
import { MapPin, X, CheckCircle, Navigation } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { lookupPincode, lookupPincodeAsync } from '../utils/pincodeData';

const POPULAR_METROS = [
  { name: 'Palghar / Thane', pin: '401404' },
  { name: 'Mumbai', pin: '400001' },
  { name: 'Pune', pin: '411001' },
  { name: 'Bengaluru', pin: '560001' },
  { name: 'New Delhi', pin: '110001' },
  { name: 'Hyderabad', pin: '500001' },
  { name: 'Kolkata', pin: '700001' },
  { name: 'Ahmedabad', pin: '380001' }
];

const PincodeModal = ({ isOpen, onClose }) => {
  const { currentPincode, deliveryLocation, setDeliveryLocation, detectUserLocation, isDetectingLocation, showToast } = useApp();
  const [pinInput, setPinInput] = useState(currentPincode || deliveryLocation?.pincode || '401404');
  const [detectedLocation, setDetectedLocation] = useState(null);
  const [isResolving, setIsResolving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      const activePin = currentPincode || deliveryLocation?.pincode || '401404';
      setPinInput(activePin);
      setErrorMsg('');
      if (activePin) {
        const info = lookupPincode(activePin);
        if (info) setDetectedLocation(info);
      }
    }
  }, [isOpen, currentPincode, deliveryLocation]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handlePincodeChange = async (val) => {
    const clean = val.replace(/\D/g, '').slice(0, 6);
    setPinInput(clean);
    setErrorMsg('');

    if (clean.length === 6) {
      setIsResolving(true);
      const info = await lookupPincodeAsync(clean);
      setIsResolving(false);
      if (info) {
        setDetectedLocation(info);
      }
    } else {
      setDetectedLocation(null);
    }
  };

  const handleApply = async (pinToApply) => {
    const targetPin = pinToApply || pinInput;
    if (targetPin.length !== 6) {
      setErrorMsg('Please enter a valid 6-digit Indian Pincode.');
      return;
    }

    setIsResolving(true);
    const info = await lookupPincodeAsync(targetPin);
    setIsResolving(false);

    if (info) {
      if (setDeliveryLocation) {
        setDeliveryLocation(info);
      }
      try {
        localStorage.setItem('abkharido_delivery_pincode', JSON.stringify(info));
      } catch (e) {}

      if (showToast) {
        showToast(`📍 Delivery location set to ${info.city} (${info.pincode})`, 'success');
      }
      onClose();
    } else {
      setErrorMsg('Unable to verify serviceability for this Pincode.');
    }
  };

  const handleAutoDetectClick = async () => {
    if (!detectUserLocation) return;
    setErrorMsg('');
    const res = await detectUserLocation(true);
    if (res) {
      setPinInput(res.pincode);
      setDetectedLocation(res);
      setTimeout(() => onClose(), 500);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pincode-modal-title"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        zIndex: 999999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '12px',
        overflowY: 'auto',
        boxSizing: 'border-box'
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: '22px',
          maxWidth: '430px',
          width: '100%',
          maxHeight: 'calc(100dvh - 24px)',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '10px',
          boxSizing: 'border-box',
          boxShadow: '0 25px 50px -12px rgba(9, 13, 22, 0.38)',
          border: '1px solid #e2e8f0',
          animation: 'modalSlideUp 0.22s ease-out',
          margin: 'auto'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Signature Header Banner */}
        <div
          className="dropdown-header-banner"
          style={{
            marginBottom: '12px',
            padding: '14px 16px',
            borderRadius: '16px',
            justifyContent: 'space-between',
            gap: '10px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
            <div
              className="dropdown-avatar-circle"
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.14)',
                border: '1px solid rgba(255, 255, 255, 0.24)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: '#fbbf24'
              }}
            >
              <MapPin size={20} strokeWidth={2.4} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                id="pincode-modal-title"
                style={{
                  margin: 0,
                  fontSize: '15px',
                  fontWeight: '800',
                  color: '#ffffff',
                  letterSpacing: '-0.2px',
                  lineHeight: 1.25
                }}
              >
                Choose Delivery Location
              </h3>
              <p
                style={{
                  margin: '2px 0 0',
                  fontSize: '11.5px',
                  color: 'rgba(255,255,255,0.8)',
                  fontWeight: '500',
                  lineHeight: 1.35
                }}
              >
                Live dispatch dates &amp; instant COD availability
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location modal"
            style={{
              background: 'rgba(255,255,255,0.14)',
              border: '1px solid rgba(255,255,255,0.22)',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#ffffff',
              flexShrink: 0
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '2px 6px 6px', boxSizing: 'border-box' }}>
          {/* Auto-Detect Location Button */}
          <button
            type="button"
            onClick={handleAutoDetectClick}
            disabled={isDetectingLocation}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '11px 14px',
              background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
              border: '1.5px solid #86efac',
              borderRadius: '13px',
              color: '#15803d',
              fontWeight: '800',
              fontSize: '13px',
              lineHeight: 1.3,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: isDetectingLocation ? 'wait' : 'pointer',
              marginBottom: '14px',
              boxShadow: '0 2px 8px rgba(22, 163, 74, 0.1)',
              transition: 'all 0.2s'
            }}
          >
            {isDetectingLocation ? (
              <div
                style={{
                  width: '16px',
                  height: '16px',
                  border: '2px solid #16a34a',
                  borderTop: '2px solid transparent',
                  borderRadius: '50%',
                  animation: 'spin 1s linear infinite',
                  flexShrink: 0
                }}
              />
            ) : (
              <Navigation size={16} color="#16a34a" style={{ flexShrink: 0 }} />
            )}
            <span>{isDetectingLocation ? 'Auto-Detecting Location...' : 'Use My Current Location (Auto Detect)'}</span>
          </button>

          {/* Divider */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <div style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />
            <span
              style={{
                fontSize: '10.5px',
                color: '#94a3b8',
                fontWeight: '800',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                whiteSpace: 'nowrap'
              }}
            >
              or enter pincode
            </span>
            <div style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />
          </div>

          {/* Input + Apply Row (minWidth: 0 prevents mobile flex overflow) */}
          <div style={{ marginBottom: '14px', width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'stretch', gap: '8px', width: '100%' }}>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="postal-code"
                placeholder="Enter 6-digit Pincode"
                maxLength={6}
                value={pinInput}
                onChange={(e) => handlePincodeChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApply();
                  }
                }}
                style={{
                  flex: '1 1 0%',
                  minWidth: 0,
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '11px 14px',
                  borderRadius: '12px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '15px',
                  fontWeight: '800',
                  color: '#0f172a',
                  background: '#ffffff',
                  outline: 'none',
                  letterSpacing: '1.2px',
                  fontVariantNumeric: 'tabular-nums'
                }}
              />
              <button
                type="button"
                onClick={() => handleApply()}
                disabled={isResolving}
                style={{
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                  padding: '0 18px',
                  minHeight: '46px',
                  background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  fontWeight: '800',
                  fontSize: '13.5px',
                  cursor: isResolving ? 'wait' : 'pointer',
                  boxShadow: '0 4px 12px rgba(37, 99, 235, 0.28)'
                }}
              >
                {isResolving ? 'Checking...' : 'Apply'}
              </button>
            </div>
            {errorMsg && (
              <div style={{ color: '#ef4444', fontSize: '12px', marginTop: '6px', fontWeight: '600' }}>
                {errorMsg}
              </div>
            )}
          </div>

          {/* Detected Info Card */}
          {detectedLocation && (
            <div
              style={{
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                borderRadius: '14px',
                padding: '11px 13px',
                marginBottom: '14px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                boxSizing: 'border-box'
              }}
            >
              <CheckCircle size={18} color="#059669" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: '13px', fontWeight: '800', color: '#065f46', lineHeight: 1.3 }}>
                  Serviceable to {detectedLocation.city}, {detectedLocation.state}
                </div>
                <div style={{ fontSize: '11.5px', color: '#047857', marginTop: '2px', lineHeight: 1.35 }}>
                  ⚡ Express Delivery by <strong>{detectedLocation.deliveryDateStr}</strong> | 💵 COD Available
                </div>
              </div>
            </div>
          )}

          {/* Popular Cities (minmax(0, 1fr) + stacked label/pin prevents grid blowout on narrow viewports) */}
          <div style={{ width: '100%' }}>
            <div
              style={{
                fontSize: '11px',
                fontWeight: '800',
                color: '#64748b',
                marginBottom: '8px',
                textTransform: 'uppercase',
                letterSpacing: '0.5px'
              }}
            >
              Popular Delivery Hubs
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '8px',
                width: '100%'
              }}
            >
              {POPULAR_METROS.map((m) => {
                const isSelected = pinInput === m.pin;
                return (
                  <button
                    type="button"
                    key={m.pin}
                    onClick={() => {
                      setPinInput(m.pin);
                      handleApply(m.pin);
                    }}
                    style={{
                      minWidth: 0,
                      width: '100%',
                      boxSizing: 'border-box',
                      overflow: 'hidden',
                      padding: '7px',
                      borderRadius: '12px',
                      border: isSelected ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                      background: isSelected ? '#eff6ff' : '#f8fafc',
                      color: isSelected ? '#1d4ed8' : '#0f172a',
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '7px',
                        background: isSelected ? '#dbeafe' : '#ffffff',
                        border: isSelected ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                        color: '#2563eb',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      <MapPin size={12} strokeWidth={2.3} />
                    </span>
                    <span
                      style={{
                        minWidth: 0,
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '1px'
                      }}
                    >
                      <span
                        style={{
                          fontSize: '11.2px',
                          letterSpacing: '-0.15px',
                          fontWeight: '700',
                          lineHeight: 1.25,
                          color: isSelected ? '#1d4ed8' : '#0f172a',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {m.name}
                      </span>
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: '700',
                          lineHeight: 1.2,
                          color: isSelected ? '#2563eb' : '#64748b',
                          fontVariantNumeric: 'tabular-nums',
                          letterSpacing: '0.3px'
                        }}
                      >
                        {m.pin}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PincodeModal;
