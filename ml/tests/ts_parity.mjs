// Execute the production implementation, not a test reimplementation.
import { encode, initialState, learn, predict, recommend } from '../../src/lib/preferences.ts';
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const cases = JSON.parse(raw);
const result = cases.map(test => {
  let state = test.state ?? initialState();
  const a = encode(test.a), b = encode(test.b);
  const predictions = [predict(state, a, b)];
  const states = [state];
  for (const choice of test.choices) {
    state = learn(state, a, b, choice);
    states.push(state);
    predictions.push(predict(state, a, b));
  }
  return { a, b, predictions, states,
    ranking: recommend(test.items, 'student', {maxPrice:null,category:'All furniture',area:''}, state).map(i=>i.id) };
});
process.stdout.write(JSON.stringify(result));
