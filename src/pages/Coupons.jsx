import React, { useState, useEffect } from "react";
import { supabase } from "../services/supabase";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";

const Coupons = ({ navigateTo }) => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("available");
  const [userCoupons, setUserCoupons] = useState([]);

  useEffect(() => {
    fetchCoupons();
    if (user) {
      fetchUserCoupons();
    }
  }, [user]);

  const fetchCoupons = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("coupons")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setCoupons(data || []);
    } catch (error) {
      console.error("Erro ao buscar cupons:", error);
      showToast("❌ Erro ao carregar cupons", 3000);
    } finally {
      setLoading(false);
    }
  };

  const fetchUserCoupons = async () => {
    try {
      const { data, error } = await supabase
        .from("user_coupons")
        .select("*")
        .eq("user_id", user.id);

      if (!error && data) {
        setUserCoupons(data);
      }
    } catch (error) {
      console.error("Erro ao buscar cupons do usuário:", error);
    }
  };

  const formatPrice = (value) => {
    return value.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  };

  const formatDate = (date) => {
    if (!date) return "Sem expiração";
    return new Date(date).toLocaleDateString("pt-BR");
  };

  const isExpired = (expiresAt) => {
    if (!expiresAt) return false;
    return new Date(expiresAt) < new Date();
  };

  const availableCoupons = coupons.filter(
    (c) => c.active && !isExpired(c.expires_at),
  );
  const expiredCoupons = coupons.filter(
    (c) => !c.active || isExpired(c.expires_at),
  );

  const copyCouponCode = (code) => {
    navigator.clipboard.writeText(code);
    showToast(`✅ Cupom ${code} copiado!`, 2000);
  };

  const applyCouponToCart = (code) => {
    localStorage.setItem("applyCoupon", code);
    navigateTo("cart");
    showToast(`✅ Cupom ${code} aplicado no carrinho!`, 2000);
  };

  if (!user) {
    navigateTo("login");
    return null;
  }

  return (
    <div className="page-coupons">
      <div className="page-header">
        <h1>🏷️ Meus Cupons</h1>
        <p>Economize nas suas compras com nossos cupons exclusivos</p>
      </div>

      <div className="coupons-tabs">
        <button
          className={`tab-btn ${activeTab === "available" ? "active" : ""}`}
          onClick={() => setActiveTab("available")}
        >
          🎁 Cupons Disponíveis ({availableCoupons.length})
        </button>
        <button
          className={`tab-btn ${activeTab === "expired" ? "active" : ""}`}
          onClick={() => setActiveTab("expired")}
        >
          ⏰ Expirados ({expiredCoupons.length})
        </button>
      </div>

      {loading ? (
        <div className="loading-container">
          <div className="loading-spinner"></div>
          <p>Carregando cupons...</p>
        </div>
      ) : (
        <div className="coupons-grid">
          {(activeTab === "available" ? availableCoupons : expiredCoupons).map(
            (coupon) => (
              <div
                key={coupon.id}
                className={`coupon-card ${!coupon.active || isExpired(coupon.expires_at) ? "expired" : ""}`}
              >
                <div className="coupon-badge">
                  {coupon.discount_type === "percentage"
                    ? `${coupon.discount_value}% OFF`
                    : `R$ ${coupon.discount_value} OFF`}
                </div>
                <div className="coupon-content">
                  <h3 className="coupon-title">{coupon.code}</h3>
                  <p className="coupon-description">
                    {coupon.discount_type === "percentage"
                      ? `${coupon.discount_value}% de desconto em toda a compra`
                      : `R$ ${coupon.discount_value} de desconto`}
                  </p>
                  <div className="coupon-rules">
                    <div className="rule-item">
                      <span>💰 Mínimo:</span>
                      <strong>{formatPrice(coupon.min_purchase)}</strong>
                    </div>
                    {coupon.max_discount && (
                      <div className="rule-item">
                        <span>🔽 Máx desconto:</span>
                        <strong>{formatPrice(coupon.max_discount)}</strong>
                      </div>
                    )}
                    <div className="rule-item">
                      <span>⏰ Expira:</span>
                      <strong>{formatDate(coupon.expires_at)}</strong>
                    </div>
                    <div className="rule-item">
                      <span>📊 Usos:</span>
                      <strong>
                        {coupon.used_count} / {coupon.usage_limit || "∞"}
                      </strong>
                    </div>
                  </div>
                  {coupon.active && !isExpired(coupon.expires_at) ? (
                    <div className="coupon-actions">
                      <button
                        className="btn-copy"
                        onClick={() => copyCouponCode(coupon.code)}
                      >
                        📋 Copiar código
                      </button>
                      <button
                        className="btn-use"
                        onClick={() => applyCouponToCart(coupon.code)}
                      >
                        🛒 Usar agora
                      </button>
                    </div>
                  ) : (
                    <div className="coupon-expired-badge">
                      {!coupon.active
                        ? "❌ Cupom desativado"
                        : "⏰ Cupom expirado"}
                    </div>
                  )}
                </div>
              </div>
            ),
          )}
        </div>
      )}

      {activeTab === "available" &&
        availableCoupons.length === 0 &&
        !loading && (
          <div className="no-coupons">
            <span>🏷️</span>
            <h3>Nenhum cupom ativo no momento</h3>
            <p>Fique ligado, em breve teremos novas promoções!</p>
          </div>
        )}
    </div>
  );
};

export default Coupons;
