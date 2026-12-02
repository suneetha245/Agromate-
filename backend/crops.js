// Ideal growing ranges per crop: [min, max] for N, P, K (kg/ha), temperature (°C),
// humidity (%), soil pH and rainfall (mm). Based on the widely used crop-recommendation dataset.
const R = {
  rice: [[60,100],[35,60],[35,45],[20,27],[80,85],[5.0,7.8],[180,300]],
  maize: [[60,100],[35,60],[15,25],[18,27],[55,75],[5.5,7.5],[60,110]],
  chickpea: [[20,60],[55,80],[75,85],[17,21],[14,20],[6.0,9.0],[65,95]],
  kidneybeans: [[0,40],[55,80],[15,25],[15,25],[18,25],[5.5,6.0],[60,150]],
  pigeonpeas: [[0,40],[55,80],[15,25],[18,37],[30,70],[4.5,7.4],[90,200]],
  mothbeans: [[0,40],[35,60],[15,25],[24,32],[40,65],[3.5,9.9],[30,75]],
  mungbean: [[0,40],[35,60],[15,25],[27,30],[80,90],[6.2,7.2],[35,60]],
  blackgram: [[20,60],[55,80],[15,25],[25,35],[60,70],[6.5,7.5],[60,75]],
  lentil: [[0,40],[55,80],[15,25],[18,30],[60,70],[5.9,7.8],[35,55]],
  pomegranate: [[0,40],[5,30],[35,45],[18,25],[85,95],[5.6,7.2],[100,115]],
  banana: [[80,120],[70,95],[45,55],[25,30],[75,85],[5.5,6.5],[90,120]],
  mango: [[0,40],[15,40],[25,35],[27,36],[45,55],[4.5,7.0],[90,100]],
  grapes: [[0,40],[120,145],[195,205],[8,42],[80,85],[5.5,6.5],[65,75]],
  watermelon: [[80,120],[5,30],[45,55],[24,27],[80,90],[6.0,7.0],[40,60]],
  muskmelon: [[80,120],[5,30],[45,55],[27,30],[90,95],[6.0,6.8],[20,30]],
  apple: [[0,40],[120,145],[195,205],[21,24],[90,95],[5.5,6.5],[100,125]],
  orange: [[0,40],[5,30],[5,15],[10,35],[90,95],[6.0,8.0],[100,120]],
  papaya: [[31,70],[46,70],[45,55],[23,44],[90,100],[6.5,7.0],[40,250]],
  coconut: [[0,40],[5,30],[25,35],[25,30],[90,100],[5.5,6.5],[130,230]],
  cotton: [[100,140],[35,60],[15,25],[22,26],[75,85],[6.0,8.0],[60,100]],
  jute: [[60,100],[35,60],[35,45],[23,27],[70,90],[6.0,7.5],[150,200]],
  coffee: [[80,120],[15,40],[25,35],[23,28],[50,70],[6.0,7.5],[115,200]],
};
const FACTORS = ['nitrogen', 'phosphorus', 'potassium', 'temperature', 'humidity', 'ph', 'rainfall'];

function recommend(input, top = 5) {
  const vals = FACTORS.map((f) => Number(input[f]));
  return Object.entries(R).map(([crop, ranges]) => {
    let total = 0; const notes = [];
    ranges.forEach(([lo, hi], i) => {
      const v = vals[i];
      const dist = v < lo ? lo - v : v > hi ? v - hi : 0;
      const tol = Math.max(hi - lo, (hi + lo) / 4, 1);
      total += Math.max(0, 1 - dist / tol);
      if (dist > 0) notes.push(`${FACTORS[i]} is ${v < lo ? 'below' : 'above'} the ideal ${lo}–${hi}`);
    });
    return { crop, score: Math.round((total / 7) * 100), notes };
  }).sort((a, b) => b.score - a.score).slice(0, top);
}
module.exports = { recommend, FACTORS };
