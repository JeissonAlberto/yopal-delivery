/*
 * Adapted from charakamihiranga/In-memory-POS-System, controller/OrderController.js
 * aa49e361fe3517d2bc8a2f4edd50039f69de2d58 (MIT).
 * MIT License
 *
 * Copyright (c) 2024 Charaka V Mihiranga
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
"use strict";
const byId = id => document.getElementById(id);
const sale = byId("sale");
byId("print")?.addEventListener("click", () => window.print());
if (sale) {
  const money = amount => "$ " + amount.toLocaleString("es-CO");
  const delivery = sale.hasAttribute("data-fee");
  const cart = new Map();
  const products = Array.from(byId("products").querySelectorAll("button"));
  const filter = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  function search() {
    const query = filter(byId("search").value);
    let shown = 0;
    for (const p of products) {
      p.hidden = !filter(p.querySelector("span").textContent).includes(query);
      if (!p.hidden) shown++;
    }
    byId("matches").textContent = shown ? shown + " productos" : "Sin coincidencias";
  }
  byId("search").addEventListener("input", search);
  // Port of addOrderDetailToTable. Merge by product id, never parse markup or money strings.
  function addOrderDetailToTable(orderDetail) {
    const existingItem = cart.get(orderDetail._itemCode);
    const existingQty = existingItem ? existingItem.qty : 0;
    const newQty = existingQty + orderDetail._orderedQty;
    const units = Array.from(cart.values()).reduce((n, item) => n + item.qty, 0);
    if (newQty > orderDetail.limit || units + orderDetail._orderedQty > 30) {
      byId("feedback").textContent = "Revisa las existencias y los límites de la venta.";
      return;
    }
    if (newQty > 0) cart.set(orderDetail._itemCode, {...orderDetail, qty: newQty});
    else cart.delete(orderDetail._itemCode);
    byId("feedback").textContent = "";
    updateTotal();
  }
  for (const p of products) {
    p.addEventListener("click", () => addOrderDetailToTable({
      _itemCode: p.dataset.code, _itemName: p.querySelector("span").textContent,
      _itemPrice: Number(p.dataset.price), _orderedQty: 1, limit: Number(p.dataset.limit)
    }));
  }
  function generateTheBalance(total) {
    if (delivery) {
      byId("balance").value = total ? "Envío incluido" : "Selecciona un producto";
      byId("confirm").disabled = !total;
      return;
    }
    const paidAmount = Number(byId("paidAmount").value);
    const balance = paidAmount - total;
    byId("balance").value = !total ? "Selecciona un producto" :
      (balance < 0 ? "Faltan " + money(-balance) : "Cambio " + money(balance));
    byId("confirm").disabled = !total || balance < 0 || !byId("paidAmount").validity.valid;
    byId("exact").disabled = !total;
  }
  function updateTotal() {
    const table = byId("cart-table");
    table.replaceChildren();
    const lines = [];
    let total = 0;
    for (const item of cart.values()) {
      const {qty, _itemCode:id, _itemPrice:price, _itemName:name} = item;
      lines.push({id, qty, price});
      total += price * qty;
      const row = document.createElement("div");
      row.className = "line";
      const label = document.createElement("span");
      label.textContent = qty + " × " + name + " · " + money(qty * price);
      row.append(label);
      for (const increment of [-1, 1]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "soft";
        b.textContent = increment === 1 ? "+" : "−";
        b.setAttribute("aria-label", (increment === 1 ? "Sumar " : "Quitar ") + name);
        b.onclick = () => {
          addOrderDetailToTable({...item, _orderedQty: increment});
          (table.children[Array.from(cart.keys()).indexOf(id)]?.children[increment === 1 ? 2 : 1] || byId("search")).focus();
        };
        row.append(b);
      }
      table.append(row);
    }
    if (total && delivery) total += Number(sale.dataset.fee);
    sale.elements.cart.value = JSON.stringify(lines);
    sale.elements.total.value = String(total);
    byId("total-order").value = money(total);
    generateTheBalance(total);
  }
  byId("paidAmount")?.addEventListener("input", () => generateTheBalance(Number(sale.elements.total.value)));
  if (!delivery) byId("exact").onclick = () => {
    byId("paidAmount").value = sale.elements.total.value;
    generateTheBalance(Number(sale.elements.total.value));
  };
  sale.addEventListener("submit", event => {
    if (byId("confirm").disabled || !window.confirm((delivery ? "¿Confirmar pedido de prueba por " : "¿Registrar prueba por ") + byId("total-order").value + "?")) {
      event.preventDefault();
      return;
    }
    byId("confirm").disabled = true;
  });
  window.addEventListener("pageshow", event => {if (event.persisted) location.reload();});
  search();
  updateTotal();
}
