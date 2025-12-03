require("dotenv").config();
const express = require("express");
const path = require("path");
const axios = require("axios");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// =======================================
//              PIX
// =======================================
app.post("/api/pix/qr-static", async (req, res) => {
  try {
    const { valor } = req.body;

    if (!valor || typeof valor !== "number") {
      return res.status(400).json({ error: "Valor inválido." });
    }

    const response = await axios.post(
      "https://api-sandbox.asaas.com/v3/pix/qrCodes/static",
      { value: valor, format: "ALL", expirationSeconds: 600 },
      {
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          access_token: process.env.ASAAS_ACCESS_TOKEN,
        },
      }
    );

    const data = response.data;

    res.json({
      qrcode: "data:image/png;base64," + data.encodedImage,
      copia_e_cola: data.payload,
      valor: data.value,
    });
  } catch (err) {
    console.log(err.response?.data || err);
    res.status(500).json({ error: "Erro ao gerar PIX" });
  }
});

// =======================================
//      PAGAMENTO PARCELADO + CARTÃO
// =======================================
app.post("/api/pagamento/parcelado", async (req, res) => {
  try {
    const {
      valorPlano,
      parcelas,
      creditCard,
      holder
    } = req.body;

    if (!valorPlano || !parcelas) {
      return res.status(400).json({ error: "Dados insuficientes." });
    }

    const token = process.env.ASAAS_ACCESS_TOKEN;

    // 1️⃣ Criar cliente automaticamente (Asaas exige customer)
    const cliente = await axios.post(
      "https://api-sandbox.asaas.com/v3/customers",
      {
        name: holder.name,
        cpfCnpj: holder.cpf,
        email: holder.email
      },
      {
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          access_token: token
        }
      }
    );

    const idCliente = cliente.data.id;

    // 2️⃣ Criar cobrança parcelada
    const pagamento = await axios.post(
      "https://api-sandbox.asaas.com/v3/payments",
      {
        billingType: "CREDIT_CARD",
        customer: idCliente,
        installmentCount: parcelas,
        totalValue: valorPlano,
        value: valorPlano / parcelas,
        description: "Assinatura do plano",
        dueDate: new Date().toISOString().split("T")[0]
      },
      {
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          access_token: token
        }
      }
    );

    const paymentId = pagamento.data.id;

    // 3️⃣ Debitar cartão
    const debitar = await axios.post(
      `https://api-sandbox.asaas.com/v3/payments/${paymentId}/payWithCreditCard`,
      {
        creditCard: {
          holderName: holder.name,
          number: creditCard.number,
          expiryMonth: creditCard.expiry.split("/")[0],
          expiryYear: "20" + creditCard.expiry.split("/")[1],
          ccv: creditCard.cvv,
        },
        creditCardHolderInfo: {
          name: holder.name,
          email: holder.email,
          cpfCnpj: holder.cpf,
          postalCode: "00000000",
          addressNumber: "0",
          mobilePhone: "00000000000"
        }
      },
      {
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          access_token: token
        }
      }
    );

    res.json({
      sucesso: true,
      parcelaCriada: pagamento.data,
      cartao: debitar.data
    });

  } catch (err) {
    console.error("Erro:", err.response?.data || err);
    res.status(500).json({
      erro: "Falha ao criar pagamento parcelado",
      detalhes: err.response?.data
    });
  }
});

// =======================================
//              FRONTEND
// =======================================
app.get("/planos", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "planos.html"));
});

app.listen(PORT, "0.0.0.0", () =>
  console.log(`Servidor rodando na porta ${PORT}`)
);
