import React, { useState, useRef } from 'react';
import { useApp, isSameCartItem } from '../context/AppContext';
import { Heart, ShoppingCart, Check, Truck, Star } from 'lucide-react';
import LazyImage from './LazyImage';
import ProductQuickPreviewModal from './ProductQuickPreviewModal';
import { calculateCoinReward } from '../utils/coinUtils';
import { selectCartProduct } from '../utils/cartSelection.js';


// Color map for standard swatches
const COLOR_PALETTE = {
  black: '#0f172a',
  space: '#1e293b',
  midnight: '#0f172a',
  white: '#f8fafc',
  silver: '#cbd5e1',
  grey: '#64748b',
  gray: '#64748b',
  titanium: '#94a3b8',
  natural: '#d1d5db',
  blue: '#2563eb',
  navy: '#1e3a8a',
  gold: '#fbbf24',
  green: '#16a34a',
  red: '#dc2626',
  pink: '#f472b6',
  purple: '#9333ea',
  cream: '#fef3c7'
};

function resolveSwatchColor(colorName) {
  if (!colorName) return '#0f172a';
  const lower = colorName.toLowerCase();
  for (const [key, hex] of Object.entries(COLOR_PALETTE)) {
    if (lower.includes(key)) return hex;
  }
  return '#475569';
}

const ProductCard = ({ product, onNavigateProduct }) => {
  const { addToCart, updateCartQty, currentUser, wishlist, toggleWishlist, showToast, cart } = useApp();
  const [isHovered, setIsHovered] = useState(false);
  const [isJustAdded, setIsJustAdded] = useState(false);
  const [selectedColorIdx, setSelectedColorIdx] = useState(0);

  // Long Press Peek & Share Preview State
  const [showQuickPreview, setShowQuickPreview] = useState(false);
  const longPressTimerRef = useRef(null);
  const touchStartPosRef = useRef({ x: 0, y: 0 });
  const isLongPressTriggeredRef = useRef(false);

  if (!product) return null;

  const prodId = product.id || product._id;
  const isInWishlist = Array.isArray(wishlist) && wishlist.some(id => id === prodId || id.id === prodId);

  const selectedProduct = selectCartProduct(product, product.colorModels?.[selectedColorIdx]?.name);
  const cartItem = selectedProduct ? (cart || []).find(item => isSameCartItem(item, selectedProduct)) : null;
  const quantityInCart = cartItem?.quantity || 0;


  // Flash Sale Engine Check
  const isFlashSale = product.flashSale?.isActive && new Date(product.flashSale.endTime) > new Date();
  const price = selectedProduct?.price ?? (isFlashSale ? product.flashSale.price : (product.price || 0));
  const originalPrice = selectedProduct?.originalPrice ?? product.originalPrice ?? price;
  const discountPercent = originalPrice > 0 ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;

  // Standardized dynamic earnings display
  const userEarningsCoins = calculateCoinReward(price);

  // Dynamic Color Swatches & Swappable Packshot
  const hasColorModels = Array.isArray(product.colorModels) && product.colorModels.length > 0;
  const activeColorModel = hasColorModels ? product.colorModels[selectedColorIdx] : null;
  const displayedImage = activeColorModel?.primaryImage || (activeColorModel?.images && activeColorModel.images[0]) || product.image;

  // Financial & Logistics calculations
  const emiPerMonth = price >= 1500 ? Math.round(price / 6) : 0;
  const deliveryETA = 'Standard Delivery (2 to 5 Days)';

  const handleWishlistToggle = (e) => {
    e.stopPropagation();
    if (toggleWishlist) toggleWishlist(prodId);
  };

  const handleAddToCart = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (quantityInCart > 0) return;
    if (!selectedProduct || selectedProduct.stock < 1 || product.inStock === false) {
      showToast?.('This option is currently out of stock.', 'warning');
      return;
    }
    addToCart(selectedProduct, 1);
    setIsJustAdded(true);
    setTimeout(() => setIsJustAdded(false), 2000);
  };



  // Long press touch handlers
  const handleTouchStart = (e) => {
    if (e.touches && e.touches.length > 0) {
      touchStartPosRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
    isLongPressTriggeredRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true;
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(35); } catch (_) {}
      }
      setShowQuickPreview(true);
    }, 420);
  };

  const handleTouchMove = (e) => {
    if (e.touches && e.touches.length > 0) {
      const dx = Math.abs(e.touches[0].clientX - touchStartPosRef.current.x);
      const dy = Math.abs(e.touches[0].clientY - touchStartPosRef.current.y);
      if (dx > 10 || dy > 10) {
        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      }
    }
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
  };

  const handleCardClick = (e) => {
    if (isLongPressTriggeredRef.current) {
      e.preventDefault();
      e.stopPropagation();
      isLongPressTriggeredRef.current = false;
      return;
    }
    if (onNavigateProduct) {
      onNavigateProduct(prodId);
    }
  };

  return (
    <>
      <div 
        className="card product-card" 
        style={{
          ...styles.card,
          transform: isHovered ? 'translateY(-4px)' : 'translateY(0)',
          boxShadow: isHovered
            ? '0 18px 36px -8px rgba(15, 23, 42, 0.11), 0 4px 12px -2px rgba(37, 99, 235, 0.06)'
            : '0 2px 8px -2px rgba(15, 23, 42, 0.04)',
          borderColor: isHovered ? 'rgba(37, 99, 235, 0.25)' : 'rgba(15, 23, 42, 0.07)',
          WebkitTouchCallout: 'none',
          userSelect: 'none'
        }} 
        onClick={handleCardClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onContextMenu={(e) => { if (isLongPressTriggeredRef.current) e.preventDefault(); }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Standardized 1:1 Image Canvas */}
        <div className="product-card-image-wrapper" style={styles.imageWrapper}>
          {/* Top Left Value Micro-Badges */}
          <div style={{ position: 'absolute', top: '8px', left: '8px', display: 'flex', flexDirection: 'column', gap: '4px', zIndex: 2 }}>
            {product.badge === 'bestseller' || (!product.badge && product.rating >= 4.7) ? (
              <span style={styles.badgeBestseller}>BESTSELLER</span>
            ) : product.badge === 'trending' || (!product.badge && product.rating >= 4.4) ? (
              <span style={styles.badgeTrending}>TOP CHOICE</span>
            ) : discountPercent >= 30 ? (
              <span style={styles.badgeDeal}>{discountPercent}% OFF</span>
            ) : null}
          </div>

          {/* Top Right Wishlist Button */}
          <button 
            type="button"
            style={styles.wishlistBtn}
            onClick={handleWishlistToggle}
            title={isInWishlist ? "Remove from Wishlist" : "Save to Wishlist"}
            aria-label={isInWishlist ? `Remove ${product.name} from Wishlist` : `Save ${product.name} to Wishlist`}
          >
            <Heart 
              size={15} 
              fill={isInWishlist ? '#f43f5e' : 'none'} 
              color={isInWishlist ? '#f43f5e' : '#64748b'} 
              strokeWidth={2.2} 
            />
          </button>
          
          {/* Packshot Image Normalized with smooth swap */}
          <div style={{ 
            width: '100%', 
            height: '100%', 
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
            transform: isHovered ? 'scale(1.05)' : 'scale(1)'
          }}>
            <LazyImage 
              src={displayedImage} 
              alt={product.name} 
              style={{ width: '100%', height: '100%', objectFit: 'contain' }} 
            />
          </div>
        </div>

        {/* Product Information Area */}
        <div className="product-card-info" style={styles.info}>
          
          {/* Interactive Color Variant Swatches (If Available) */}
          {hasColorModels && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minHeight: '18px', margin: '2px 0 4px' }} onClick={e => e.stopPropagation()}>
              {product.colorModels.slice(0, 5).map((cm, idx) => {
                const swatchBg = resolveSwatchColor(cm.name);
                const isSelected = selectedColorIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    title={cm.name}
                    aria-label={`Select color ${cm.name}`}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedColorIdx(idx);
                    }}
                    onMouseEnter={() => setSelectedColorIdx(idx)}
                    style={{
                      width: '14px',
                      height: '14px',
                      borderRadius: '50%',
                      backgroundColor: swatchBg,
                      border: isSelected ? '2px solid var(--brand-accent)' : '1.5px solid #cbd5e1',
                      outline: isSelected ? '1px solid var(--brand-accent)' : 'none',
                      outlineOffset: '1px',
                      cursor: 'pointer',
                      padding: 0,
                      transition: 'transform 0.15s ease'
                    }}
                  />
                );
              })}
              {product.colorModels.length > 5 && (
                <span style={{ fontSize: '10px', color: '#94a3b8', fontWeight: '700' }}>
                  +{product.colorModels.length - 5}
                </span>
              )}
            </div>
          )}

          {/* Product Title (2-Line Clamp) */}
          <h4 className="product-card-name" style={styles.name} title={product.name}>
            {product.name}
          </h4>

          {/* Rating & AB Coins Trust Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px', marginTop: 'auto', paddingTop: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              {Number(product.rating) > 0 && (
                <span style={styles.ratingTag}>
                  <span style={{ fontSize: '11px', fontWeight: '800' }}>{product.rating}</span>
                  <Star size={10} fill="#059669" color="#059669" />
                </span>
              )}
              {(() => {
                const count = Array.isArray(product.reviews) && product.reviews.length > 0
                  ? product.reviews.length
                  : (typeof product.reviewsCount === 'number' && product.reviewsCount > 0 ? product.reviewsCount : 0);
                if (count > 0) {
                  return (
                    <span style={styles.reviewsCount}>
                      ({count > 999 ? `${(count / 1000).toFixed(1)}k` : count})
                    </span>
                  );
                }
                return null;
              })()}
            </div>
            {userEarningsCoins > 0 && (
              <span style={{ fontSize: '9.5px', fontWeight: '800', background: '#fffbeb', color: '#b45309', border: '1px solid #fde68a', padding: '1px 5px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
                🪙 +{userEarningsCoins} Coins
              </span>
            )}
          </div>

          {/* Price Stack & Discount Row */}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
            <span style={styles.price}>₹{price.toLocaleString('en-IN')}</span>
            {discountPercent > 0 && (
              <>
                <span style={styles.originalPrice}>₹{originalPrice.toLocaleString('en-IN')}</span>
                <span style={{ fontSize: '11px', fontWeight: '800', color: '#059669' }}>
                  ({discountPercent}% off)
                </span>
              </>
            )}
          </div>

          {/* Delivery Note & 1P/3P Trust Badge */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '3px', fontSize: '9.5px', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '3px', color: '#059669', fontWeight: '700' }}>
              <Truck size={10} color="#059669" />
              <span>{deliveryETA}</span>
            </div>
            {!(Boolean(product.vendorId || product.sellerId || (product.channel === '3P') || (product.sellerShopName && product.sellerShopName !== 'AbKharido Direct'))) ? (
              <span style={{ fontSize: '9px', fontWeight: '800', background: '#dbeafe', color: '#1d4ed8', padding: '1px 5px', borderRadius: '4px' }}>
                ⚡ 1P Direct
              </span>
            ) : (
              <span style={{ fontSize: '9px', fontWeight: '800', background: '#f3e8ff', color: '#7e22ce', padding: '1px 5px', borderRadius: '4px' }}>
                🏪 Verified Seller
              </span>
            )}
          </div>

          {/* Primary Marketplace Add to Cart / In Bag Stepper */}
          {quantityInCart > 0 ? (
            <div 
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                height: '32px',
                borderRadius: '6px',
                background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                border: '1px solid #059669',
                padding: '2px',
                boxSizing: 'border-box',
                boxShadow: '0 2px 6px rgba(5, 150, 105, 0.2)',
                color: '#ffffff',
                marginTop: '6px'
              }}
              onClick={(e) => {
                e.stopPropagation();
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  updateCartQty(cartItem.product, quantityInCart - 1);
                }}
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '4px',
                  background: 'rgba(255, 255, 255, 0.2)',
                  border: 'none',
                  color: '#ffffff',
                  fontSize: '16px',
                  fontWeight: '900',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'background 0.15s ease'
                }}
                title="Decrease quantity"
              >
                -
              </button>
              
              <div 
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (typeof window !== 'undefined') {
                    window.location.href = '/cart';
                  }
                }}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  fontSize: '11px',
                  fontWeight: '800',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '3px'
                }}
                title="View in Bag (Click to open Cart)"
              >
                <Check size={11} strokeWidth={3} />
                <span>{quantityInCart} in Bag</span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  updateCartQty(cartItem.product, quantityInCart + 1);
                }}
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '4px',
                  background: 'rgba(255, 255, 255, 0.2)',
                  border: 'none',
                  color: '#ffffff',
                  fontSize: '16px',
                  fontWeight: '900',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'background 0.15s ease'
                }}
                title="Increase quantity"
              >
                +
              </button>
            </div>
          ) : (
            <button 
              className="product-add-to-cart-btn" 
              style={{
                ...styles.addBtn,
                background: isJustAdded 
                  ? 'linear-gradient(135deg, #059669 0%, #10b981 100%)' 
                  : (isHovered ? 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)' : '#090d16'),
                boxShadow: isHovered && !isJustAdded ? '0 6px 16px -2px rgba(37, 99, 235, 0.35)' : '0 2px 6px rgba(15, 23, 42, 0.1)'
              }}
              onClick={handleAddToCart}
            >
              {isJustAdded ? (
                <>
                  <Check size={14} color="#ffffff" strokeWidth={3} />
                  <span>Added to Bag</span>
                </>
              ) : (
                <>
                  <ShoppingCart size={13} color="#ffffff" />
                  <span>Add to Bag</span>
                </>
              )}
            </button>
          )}

        </div>
      </div>

      {/* Long Press Quick Peek & Share Modal */}
      {showQuickPreview && (
        <ProductQuickPreviewModal
          product={product}
          isOpen={showQuickPreview}
          onClose={() => setShowQuickPreview(false)}
          onNavigateProduct={onNavigateProduct}
        />
      )}
    </>
  );
};

const styles = {
  card: {
    backgroundColor: '#ffffff',
    borderRadius: '18px',
    border: '1px solid rgba(15, 23, 42, 0.07)',
    overflow: 'hidden',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    height: '100%',
    padding: '6px',
    transition: 'all 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
    boxSizing: 'border-box'
  },
  imageWrapper: {
    width: '100%',
    aspectRatio: '1 / 1',
    padding: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'radial-gradient(circle at 50% 45%, #ffffff 0%, #f8fafc 100%)',
    borderRadius: '13px',
    border: '1px solid rgba(15, 23, 42, 0.04)',
    position: 'relative',
    overflow: 'hidden',
    boxSizing: 'border-box',
  },
  badgeBestseller: {
    background: '#090d16', 
    color: '#fde047', 
    fontSize: '9px', 
    fontWeight: '800', 
    padding: '3px 8px', 
    borderRadius: '999px', 
    letterSpacing: '0.4px',
    boxShadow: '0 2px 8px rgba(9, 13, 22, 0.18)',
    display: 'inline-block'
  },
  badgeTrending: {
    background: '#2563eb', 
    color: 'white', 
    fontSize: '9px', 
    fontWeight: '800', 
    padding: '3px 8px', 
    borderRadius: '999px', 
    letterSpacing: '0.4px',
    boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)',
    display: 'inline-block'
  },
  badgeDeal: {
    background: '#e11d48', 
    color: 'white', 
    fontSize: '9px', 
    fontWeight: '800', 
    padding: '3px 8px', 
    borderRadius: '999px', 
    letterSpacing: '0.4px',
    boxShadow: '0 2px 8px rgba(225, 29, 72, 0.22)',
    display: 'inline-block'
  },
  wishlistBtn: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    border: '1px solid rgba(15, 23, 42, 0.07)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    zIndex: 3,
    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.07)',
    transition: 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)'
  },
  info: {
    padding: '8px 6px 6px',
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    gap: '2px',
    boxSizing: 'border-box'
  },
  name: {
    fontFamily: "'Outfit', sans-serif",
    fontSize: '13px',
    fontWeight: '700',
    color: '#090d16',
    lineHeight: '1.3',
    minHeight: '34px',
    maxHeight: '34px',
    overflow: 'hidden',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    letterSpacing: '-0.015em',
    margin: '2px 0 0 0'
  },
  ratingTag: {
    backgroundColor: '#ecfdf5',
    color: '#047857',
    border: '1px solid #a7f3d0',
    fontSize: '10.5px',
    fontWeight: '800',
    padding: '2px 6px',
    borderRadius: '6px',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px'
  },
  reviewsCount: {
    fontSize: '11px',
    color: '#64748b',
    fontWeight: '600'
  },
  price: {
    fontFamily: "'Outfit', sans-serif",
    fontSize: '16px',
    fontWeight: '900',
    color: '#090d16',
    letterSpacing: '-0.03em',
    lineHeight: 1.1
  },
  originalPrice: {
    fontSize: '11.5px',
    textDecoration: 'line-through',
    color: '#94a3b8',
    fontWeight: '600'
  },
  addBtn: {
    marginTop: '8px',
    width: '100%',
    padding: '0 12px',
    height: '36px',
    borderRadius: '10px',
    border: 'none',
    color: '#ffffff',
    fontFamily: "'Outfit', sans-serif",
    fontSize: '12.5px',
    fontWeight: '800',
    letterSpacing: '0.01em',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    cursor: 'pointer',
    transition: 'all 0.22s cubic-bezier(0.22, 1, 0.36, 1)'
  }
};

export default React.memo(ProductCard);
