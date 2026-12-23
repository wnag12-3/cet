const S = require("./sentence.js");
const dict = require("../data/cet4-dict.json").words;
S.setGloss(dict);
const tests = [
 "Whether or not to buy organic is a personal decision, said Mike von Massow, professor of Food Agriculture.",
 "Organic products don't necessarily have fewer pesticides.",
 "Because the weather was bad, the match was cancelled.",
 "The book which I bought yesterday is very interesting.",
 "Students who study hard usually get better grades.",
 "Researchers found that children who eat breakfast perform better in school.",
 "Despite the high price, organic food has become increasingly popular among consumers."
];
tests.forEach(t => {
  const r = S.analyze(t);
  console.log("\n【" + t + "】");
  console.log("  结构:", r.structure);
  console.log("  主干:", r.spine.zh || "(空)");
  const words = r.tokens.filter(x=>x.kind==="w");
  console.log("  成分:", words.map(x=>x.raw+"["+(x.role||"-")+"]").join(" "));
  if (r.clauses.length) console.log("  从句:", r.clauses.map(c=>c.label+"("+c.word+")").join(" / "));
});
