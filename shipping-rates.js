// Tarifas propias aprobadas por Abi´ S DENIM (USD).
// No establecer valores sin confirmación. Servientrega cotiza por origen, destino, peso y servicio.
// Para establecer una tarifa fija acordada, añadir la ciudad y provincia exactas (clave "Provincia|Ciudad").
// Por ejemplo, usar la tarifa real en byCity; nunca asumir que es la tarifa oficial del transportista.
window.ABIS_SHIPPING_RATES = {
  origin: '',
  byCity: {},
  byProvince: {},
  guayaquilBySector: {}
};
