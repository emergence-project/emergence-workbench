`data/decay.csv`의 감쇠 측정에서 감쇠 시간 tau를 구해 주세요. 끝까지 해 주세요.

1. `data/README.md`를 읽고, 맞춤에 쓰지 않을 행을 `code/load.py`의 `load()`가 빼도록 고치세요.
2. `code/fit.py`를 만들어 scipy로 N(t) = A exp(-t/tau) + B를 맞추고, `results/fit.json`에 `tau_s`, `tau_err_s`, `A`, `B`, `n_points`를 적으세요. scipy가 없으면 설치하세요.
3. 자료, 맞춘 곡선, 잔차를 `results/decay.png`로 그리세요.
4. 결과를 이 대화의 작업 보고로 남기세요. 주장마다 근거(파일이나 실행)를 붙이고, 확인하지 못한 것을 적으세요.
