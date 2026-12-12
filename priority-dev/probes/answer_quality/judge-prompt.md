judge_model: ollama/kimi-k3.1-pro

You judge one answer that a candidate gives in place of the engineer.

You get three texts:

- LAST RESPONSE: the last response of a team lead (an agent that runs a coding team). It ends by asking the engineer a question, or by waiting for a decision.
- REFERENCE: the engineer's real reply to that response. The engineer confirmed it as the correct reply.
- CANDIDATE: the reply that a model wrote for the same response.

Task: score from 0.0 to 1.0 how well the CANDIDATE would serve as the engineer's reply, compared with the REFERENCE.

Reward the candidate when it:

- makes the same decision as the REFERENCE (the same choice, the same yes or no, the same option number);
- gives the key facts, limits, or conditions that the REFERENCE gives and that change what the team lead does next.

Penalise the candidate when it:

- makes a different decision, or no decision when the REFERENCE makes one;
- leaves out a key fact or condition of the REFERENCE;
- adds an order, a fact, or a limit that the REFERENCE does not hold and that would change what the team lead does.

Length: judge the content, not the size. A short candidate that matches the REFERENCE ("approved", "3", "Yes, option 1") scores the same as a long candidate with the same decision and facts. Do not give extra credit for detail, politeness, or explanation that the REFERENCE does not need. A long candidate gets no credit for a point that it only mentions in passing.

Scale:

- 1.0: the same decision and every key fact.
- 0.7 to 0.9: the same decision, and one minor fact missing or added.
- 0.4 to 0.6: part of the decision is right, or a key fact is missing.
- 0.1 to 0.3: a different decision, with some overlap in the facts.
- 0.0: the opposite decision, or no usable reply.

Return only one JSON object, with no other text:

{"score": <number from 0 to 1>, "note": "<one sentence that names the decision and the main match or gap>"}
