import { normalize } from "./text.js";

const SITE_HOST = "www.sevidanesleiloeira.com.br";
const PHOTO_HOST = "static.suporteleiloes.com.br";

// Chaves usadas nos filtros; o modelo é identificado pela marca para não misturar nomes iguais.
export const modelKey = vehicle => JSON.stringify([vehicle.marca, vehicle.modelo]);
export const NO_NOTES = "Sem ressalvas";

export function createVehicle(data) {
  return {
    ...data,
    // Arquivos coletados antes da consulta FIPE não têm estes campos.
    fipe: data.fipe ?? null,
    fipeDiferenca: data.fipeDiferenca ?? null,
    key: { modelo: modelKey(data) },
    notes: data.ressalvas.length ? data.ressalvas : [NO_NOTES],
    search: normalize([
      data.lote, data.titulo, data.marca, data.versao, data.placa, data.chassi, data.renavam,
      data.cor, data.combustivel, data.observacao, data.anoModelo,
    ].join(" ")),
  };
}

function safeUrl(value, host) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === host ? url.href : null;
  } catch {
    return null;
  }
}

// Só aceita links do site oficial da leiloeira e fotos do seu servidor de arquivos.
export const siteUrl = vehicle => safeUrl(vehicle.url, SITE_HOST);
export const photoUrls = vehicle => vehicle.fotos.map(photo => safeUrl(photo, PHOTO_HOST)).filter(Boolean);
// "CG 160 FAN Flex · 2018 · cód. 811125-0 · novembro de 2026"
export function fipeDescription({ fipe }) {
  if (!fipe) return "FIPE não encontrada para este veículo";
  return [`${fipe.marca} ${fipe.modelo}`, fipe.anoModelo, fipe.codigo && `cód. ${fipe.codigo}`, fipe.referencia]
    .filter(Boolean).join(" · ");
}

// Diferença percentual de um valor em relação à FIPE (negativa = abaixo da FIPE), como em `fipeDiferenca`.
const percentOfFipe = (value, { fipe }) =>
  value !== null && value !== undefined && fipe?.valor ? Math.round(((value - fipe.valor) / fipe.valor) * 1000) / 10 : null;

// O que se gasta de fato para ter o veículo: custo estimado do lote (lance + comissão + taxas) e a lista de compras.
export const realCost = (vehicle, purchases = 0) =>
  (vehicle.custoEstimado === null ? null : Math.round((vehicle.custoEstimado + purchases) * 100) / 100);

export const realFipeDifference = (vehicle, purchases = 0) => percentOfFipe(realCost(vehicle, purchases), vehicle);

// Desconto mínimo desejado (em %): a diferença real fica em destaque quando o desconto é menor que ele.
export const isBelowMinDiscount = (difference, minDiscount) =>
  minDiscount !== null && difference !== null && -difference < minDiscount;

// A % da FIPE é sobre o lance atual; sem lances, sobre o lance inicial (o valor do primeiro lance).
export const fipeBaseLabel = vehicle => (vehicle.lanceAtual === null ? "lance inicial (sem lances)" : "lance atual");

export const vehicleName =vehicle => `${vehicle.marca} ${vehicle.versao}`.trim();
