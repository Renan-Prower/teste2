import React, { useState, useEffect } from "react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { supabase } from "../services/supabase";

const Cart = ({ navigateTo }) => {
  const { cart, removeFromCart, updateQuantity, clearCart, getCartTotal } =
    useCart();
  const { user, profile, updateProfile } = useAuth();
  const { showToast } = useToast();
  const [showModal, setShowModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("pix");
  const [couponCode, setCouponCode] = useState("");
  const [couponApplied, setCouponApplied] = useState(null);
  const [discount, setDiscount] = useState(0);
  const [qrCode, setQrCode] = useState(null);
  const [loading, setLoading] = useState(false);
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [showCouponsList, setShowCouponsList] = useState(false);
  const [showCpfModal, setShowCpfModal] = useState(false);
  const [cpfInput, setCpfInput] = useState("");

  const formatPrice = (value) => {
    return value.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  };

  const formatCpf = (value) => {
    const numbers = value.replace(/\D/g, "");
    if (numbers.length <= 11) {
      return numbers
        .replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
        .slice(0, 14);
    }
    return value;
  };

  const validateCpf = (cpf) => {
    const numbers = cpf.replace(/\D/g, "");
    if (numbers.length !== 11) return false;

    // Verificar se todos os dígitos são iguais
    if (/^(\d)\1{10}$/.test(numbers)) return false;

    // Validar primeiro dígito verificador
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += parseInt(numbers.charAt(i)) * (10 - i);
    }
    let digit = 11 - (sum % 11);
    if (digit >= 10) digit = 0;
    if (digit !== parseInt(numbers.charAt(9))) return false;

    // Validar segundo dígito verificador
    sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += parseInt(numbers.charAt(i)) * (11 - i);
    }
    digit = 11 - (sum % 11);
    if (digit >= 10) digit = 0;
    if (digit !== parseInt(numbers.charAt(10))) return false;

    return true;
  };

  const checkCpfExists = async (cpf) => {
    const numbers = cpf.replace(/\D/g, "");
    const { data, error } = await supabase
      .from("user_profiles")
      .select("cpf")
      .eq("cpf", numbers)
      .neq("id", user?.id)
      .maybeSingle();

    return !!data;
  };

  const saveCpf = async () => {
    const cpfNumbers = cpfInput.replace(/\D/g, "");

    if (cpfNumbers.length !== 11) {
      showToast("❌ CPF inválido. Digite 11 números", 3000);
      return;
    }

    if (!validateCpf(cpfInput)) {
      showToast("❌ CPF inválido. Verifique os dígitos", 3000);
      return;
    }

    const exists = await checkCpfExists(cpfInput);
    if (exists) {
      showToast("❌ Este CPF já está cadastrado em outra conta", 3000);
      return;
    }

    const { error } = await updateProfile({ cpf: cpfNumbers });
    if (error) {
      showToast("❌ Erro ao salvar CPF", 3000);
    } else {
      showToast("✅ CPF salvo com sucesso!");
      setShowCpfModal(false);
      setCpfInput("");
      // Prosseguir com o checkout
      proceedToCheckout();
    }
  };

  const subtotal = getCartTotal();
  const frete = subtotal >= 500 ? 0 : 29.9;
  const total = subtotal + frete - discount;

  useEffect(() => {
    fetchAvailableCoupons();
  }, []);

  const fetchAvailableCoupons = async () => {
    try {
      const { data, error } = await supabase
        .from("coupons")
        .select("*")
        .eq("active", true)
        .gte("expires_at", new Date().toISOString());

      if (!error && data) {
        setAvailableCoupons(data);
      }
    } catch (error) {
      console.error("Erro ao buscar cupons:", error);
    }
  };

  const applyCoupon = async () => {
    if (!couponCode) {
      showToast("❌ Digite um código de cupom", 3000);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("coupons")
        .select("*")
        .eq("code", couponCode.toUpperCase())
        .eq("active", true)
        .gte("expires_at", new Date().toISOString())
        .single();

      if (error || !data) {
        showToast("❌ Cupom inválido ou expirado", 3000);
        return;
      }

      if (subtotal < data.min_purchase) {
        showToast(
          `❌ Mínimo de compra: ${formatPrice(data.min_purchase)}`,
          3000,
        );
        return;
      }

      let discountAmount = 0;
      if (data.discount_type === "percentage") {
        discountAmount = (subtotal * data.discount_value) / 100;
        if (data.max_discount && discountAmount > data.max_discount) {
          discountAmount = data.max_discount;
        }
      } else {
        discountAmount = data.discount_value;
      }

      setDiscount(discountAmount);
      setCouponApplied(data);
      showToast(
        `✅ Cupom aplicado! Desconto de ${formatPrice(discountAmount)}`,
        3000,
      );
    } catch (error) {
      showToast("❌ Cupom inválido", 3000);
    }
  };

  const generatePixQRCode = () => {
    const pixKey = "nexus.store@email.com";
    const amount = total.toFixed(2);
    const merchant = "NEXUS Store";
    const city = "Sao Paulo";

    const payload = `00020126580014BR.GOV.BCB.PIX0136${pixKey}5204000053039865404${amount}5802BR5913${merchant}6008${city}62070503***6304`;
    setQrCode(payload);
  };

  const proceedToCheckout = () => {
    if (paymentMethod === "pix") {
      generatePixQRCode();
    }
    setShowModal(true);
  };

  const handleCheckout = () => {
    if (!user) {
      showToast("🔒 Faça login para finalizar a compra", 3000);
      navigateTo("login");
      return;
    }

    // Verificar se tem CPF cadastrado
    if (!profile?.cpf) {
      setShowCpfModal(true);
      return;
    }

    proceedToCheckout();
  };

  const confirmCheckout = async () => {
    setLoading(true);

    try {
      const orderNumber = `NEXUS-${Date.now()}`;
      const estimatedDelivery = new Date();
      estimatedDelivery.setDate(estimatedDelivery.getDate() + 7);

      const { data: order, error: orderError } = await supabase
        .from("orders")
        .insert([
          {
            user_id: user.id,
            order_number: orderNumber,
            status: "processing",
            status_text: "Pedido confirmado",
            subtotal: subtotal,
            shipping: frete,
            discount_amount: discount,
            total: total,
            coupon_code: couponApplied?.code,
            payment_method: paymentMethod,
            estimated_delivery_date: estimatedDelivery,
            tracking_updates: [
              {
                status: "order_placed",
                date: new Date(),
                message: "Pedido realizado com sucesso",
              },
              {
                status: "payment_confirmed",
                date: new Date(),
                message: "Pagamento confirmado",
              },
            ],
          },
        ])
        .select()
        .single();

      if (orderError) throw orderError;

      for (const item of cart) {
        await supabase.from("order_items").insert([
          {
            order_id: order.id,
            product_id: item.id,
            product_name: item.name,
            product_image: item.image,
            quantity: item.qty,
            price: item.price,
            total: item.price * item.qty,
          },
        ]);
      }

      clearCart();
      setShowModal(false);
      setLoading(false);

      showToast("✅ Pedido realizado com sucesso!");
      navigateTo("orders");
    } catch (error) {
      console.error("Erro:", error);
      showToast("❌ Erro ao finalizar compra", 3000);
      setLoading(false);
    }
  };

  if (cart.length === 0) {
    return (
      <div className="page-cart">
        <div className="page-header">
          <h1>Meu Carrinho</h1>
        </div>
        <div className="cart-empty">
          <span>🛒</span>
          <h3>Seu carrinho está vazio</h3>
          <p>Adicione produtos e eles aparecerão aqui.</p>
          <button
            className="btn-primary"
            onClick={() => navigateTo("products")}
          >
            Explorar produtos
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-cart">
      <div className="page-header">
        <h1>Meu Carrinho</h1>
      </div>

      <div className="cart-container">
        <div className="cart-items">
          {cart.map((item) => (
            <div key={item.id} className="cart-item">
              <div className="cart-item-img">
                <img
                  src={item.image}
                  alt={item.name}
                  onError={(e) =>
                    (e.target.src =
                      "https://placehold.co/80x80/1a1a1a/e8ff00?text=📦")
                  }
                />
              </div>
              <div className="cart-item-info">
                <div className="cart-item-name">{item.name}</div>
                <div className="cart-item-price">
                  {formatPrice(item.price)} / un.
                </div>
                <div className="cart-item-total">
                  {formatPrice(item.price * item.qty)}
                </div>
              </div>
              <div className="cart-item-controls">
                <div className="cart-qty-controls">
                  <button onClick={() => updateQuantity(item.id, -1)}>−</button>
                  <span>{item.qty}</span>
                  <button onClick={() => updateQuantity(item.id, 1)}>+</button>
                </div>
                <button
                  className="cart-remove"
                  onClick={() => removeFromCart(item.id)}
                >
                  Remover
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="cart-summary">
          <h3>Resumo do pedido</h3>

          <div className="coupon-section">
            <input
              type="text"
              placeholder="Código do cupom"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
            />
            <button onClick={applyCoupon}>Aplicar</button>
            <button
              className="btn-coupons-list"
              onClick={() => setShowCouponsList(!showCouponsList)}
            >
              📋 Ver cupons
            </button>
          </div>

          {showCouponsList && availableCoupons.length > 0 && (
            <div className="coupons-list-dropdown">
              <h4>Cupons disponíveis</h4>
              {availableCoupons.map((coupon) => (
                <div key={coupon.id} className="coupon-item">
                  <div className="coupon-code">{coupon.code}</div>
                  <div className="coupon-discount">
                    {coupon.discount_type === "percentage"
                      ? `${coupon.discount_value}% OFF`
                      : `R$ ${coupon.discount_value} OFF`}
                  </div>
                  <div className="coupon-min">
                    Mínimo: {formatPrice(coupon.min_purchase)}
                  </div>
                  <div className="coupon-expiry">
                    Expira:{" "}
                    {new Date(coupon.expires_at).toLocaleDateString("pt-BR")}
                  </div>
                  <button onClick={() => setCouponCode(coupon.code)}>
                    Usar
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="summary-row">
            <span>Subtotal</span>
            <span>{formatPrice(subtotal)}</span>
          </div>
          <div className="summary-row">
            <span>Frete</span>
            <span>{frete === 0 ? "Grátis" : formatPrice(frete)}</span>
          </div>
          {discount > 0 && (
            <div className="summary-row">
              <span>Desconto</span>
              <span>-{formatPrice(discount)}</span>
            </div>
          )}
          <div className="summary-row total">
            <span>Total</span>
            <span>{formatPrice(total)}</span>
          </div>

          <div className="payment-methods">
            <h4>Forma de pagamento</h4>
            <label className="payment-option">
              <input
                type="radio"
                name="payment"
                value="pix"
                checked={paymentMethod === "pix"}
                onChange={(e) => setPaymentMethod(e.target.value)}
              />
              <span>💰 PIX (Pagamento instantâneo)</span>
            </label>
            <label className="payment-option">
              <input
                type="radio"
                name="payment"
                value="credit"
                checked={paymentMethod === "credit"}
                onChange={(e) => setPaymentMethod(e.target.value)}
              />
              <span>💳 Cartão de Crédito</span>
            </label>
            <label className="payment-option">
              <input
                type="radio"
                name="payment"
                value="debit"
                checked={paymentMethod === "debit"}
                onChange={(e) => setPaymentMethod(e.target.value)}
              />
              <span>💳 Cartão de Débito</span>
            </label>
          </div>

          <button className="btn-checkout" onClick={handleCheckout}>
            Finalizar Compra
          </button>
          <button className="btn-clear-cart" onClick={clearCart}>
            Limpar carrinho
          </button>
        </div>
      </div>

      {/* Modal de CPF Obrigatório */}
      {showCpfModal && (
        <div className="modal-overlay" onClick={() => setShowCpfModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">📄</div>
            <h2>CPF Obrigatório</h2>
            <p>Para realizar compras, é necessário cadastrar seu CPF.</p>
            <div className="form-group">
              <label>CPF</label>
              <input
                type="text"
                placeholder="000.000.000-00"
                value={cpfInput}
                onChange={(e) => setCpfInput(formatCpf(e.target.value))}
                maxLength="14"
              />
            </div>
            <div className="form-actions">
              <button
                className="btn-outline"
                onClick={() => setShowCpfModal(false)}
              >
                Cancelar
              </button>
              <button className="btn-primary" onClick={saveCpf}>
                Salvar e continuar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Pagamento */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">🎉</div>
            <h2>Finalizar compra</h2>

            <div className="order-summary">
              <p>
                <strong>Resumo do pedido:</strong>
              </p>
              <p>Subtotal: {formatPrice(subtotal)}</p>
              <p>Frete: {frete === 0 ? "Grátis" : formatPrice(frete)}</p>
              {discount > 0 && <p>Desconto: -{formatPrice(discount)}</p>}
              <p>
                <strong>Total: {formatPrice(total)}</strong>
              </p>
              <p>
                Forma de pagamento:{" "}
                {paymentMethod === "pix"
                  ? "PIX"
                  : paymentMethod === "credit"
                    ? "Cartão de Crédito"
                    : "Cartão de Débito"}
              </p>
            </div>

            {paymentMethod === "pix" && qrCode && (
              <div className="pix-section">
                <p>Escaneie o QR Code abaixo para pagar:</p>
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(qrCode)}`}
                  alt="QR Code PIX"
                  style={{ margin: "1rem auto", display: "block" }}
                />
                <p className="pix-code">Valor: {formatPrice(total)}</p>
                <button
                  className="btn-outline"
                  onClick={() => navigator.clipboard.writeText(qrCode)}
                  style={{ marginTop: "0.5rem" }}
                >
                  Copiar código PIX
                </button>
              </div>
            )}

            <div className="form-actions" style={{ marginTop: "1.5rem" }}>
              <button
                className="btn-outline"
                onClick={() => setShowModal(false)}
              >
                Cancelar
              </button>
              <button
                className="btn-primary"
                onClick={confirmCheckout}
                disabled={loading}
              >
                {loading
                  ? "Processando..."
                  : `Confirmar pagamento de ${formatPrice(total)}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Cart;
