
      var schemaData = [];
      var systemTree = null;
      var rbdZoomLevel = 0.9; // Default Zoom 90%
      var collapsedNodes = new Set(); // Track collapsed nodes

      function handleFileUpload(input) {
        const file = input.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: "array" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          schemaData = XLSX.utils.sheet_to_json(firstSheet, { raw: false });
          // console.log("📂 Uploaded Excel Data (Parsed):", schemaData);

          // 헤더 검증
          if (schemaData.length === 0) {
            alert("⚠️ 업로드 실패\n\n파일에 데이터가 없습니다.");
            input.value = "";
            return;
          }

          const headers = Object.keys(schemaData[0]);
          const requiredHeaders = [
            { current: ["PBS ID", "PSB ID"], name: "PBS ID" },
            { current: ["Item", "품명", "항목", "명칭", "장비명", "부품명", "이름"], name: "Item" }, // Expanded variants
            { current: ["Total Qty", "Qty", "수량 (Qty)", "수량", "Quantity"], name: "Total Qty" },
            {
              current: ["Redundancy", "이중계 (Redundancy)", "이중계", "Redun"],
              name: "Redundancy",
            },
            {
              current: ["Repairable", "수리가능 (Repairable)", "수리가능"],
              name: "Repairable",
            },
          ];

          const missingHeaders = [];
          requiredHeaders.forEach((req) => {
            const hasHeader = req.current.some((variant) => 
               headers.some(h => h.toLowerCase().trim() === variant.toLowerCase().trim())
            );
            if (!hasHeader) {
              missingHeaders.push(req.name);
            }
          });

          if (missingHeaders.length > 0) {
            alert(
              `⚠️ 잘못된 파일을 업로드했습니다.\n\n필수 헤더가 누락되었습니다:\n• ${missingHeaders.join("\n• ")}\n\n올바른 템플릿을 다운로드하여 사용하세요.`,
            );
            input.value = "";
            return;
          }

          document.getElementById("fileStatus").innerText = file.name;
          // Check if processRAM succeeded
          if (processRAM()) {
              alert(`✅ 업로드 완료되었습니다.\n파일명: ${file.name}`);
          } else {
              // Failed
              document.getElementById("fileStatus").innerText = "파일 선택";
              input.value = "";
          }
        };
        reader.readAsArrayBuffer(file);
        event.target.value = ""; // 초기화하여 재업로드 가능하게 함
      }

      function processRAM() {
        // 1. 트리 구축
        const flatMap = {};
        const levelWarnings = []; // Store data integrity warnings
        const seenIds = new Set();

        schemaData.forEach((item) => {
          // Case-Insensitive & Robust Field Getter
          const getField = (...keys) => {
            const rowKeys = Object.keys(item);
            for (const key of keys) {
              const foundKey = rowKeys.find(rk => rk.toLowerCase().trim() === key.toLowerCase().trim());
              if (foundKey !== undefined) {
                const val = item[foundKey];
                if (val !== undefined && val !== null && val.toString().trim() !== "") {
                  return val;
                }
              }
            }
            return undefined;
          };

          // Strict Number Parsing
          const isValidNumber = (val) => {
            if (val === undefined || val === null || val === "") return false;
            const str = val.toString().trim();
            return /^-?\d*\.?\d+(?:[eE][-+]?\d+)?$/.test(str);
          };

          const parseNum = (val, defaultVal = 0) => {
            if (!isValidNumber(val)) return { val: defaultVal, error: true, raw: val };
            return { val: parseFloat(val), error: false };
          };

          const id = String(getField("PBS ID", "PSB ID") || "").trim();
          if (!id) return; // ID 없으면 스킵

          // [기능 1] ID 중복 체크
          if (seenIds.has(id)) {
            levelWarnings.push(`- ID [${id}]: 중복된 PBS ID가 발견되었습니다. 각 항목의 ID는 고유해야 합니다.`);
            return;
          }
          seenIds.add(id);

          // Data Validation State
          let dataError = false;
          let dataErrorMsg = "";

          // Qty Parsing
          const rawQty = getField("Total Qty", "Qty", "수량 (Qty)", "Quantity", "수량");
          const qtyRes = parseNum(rawQty, 1);
          const qty = Math.max(1, Math.floor(qtyRes.val));
          if (qtyRes.error && rawQty !== undefined) {
            dataError = true;
            dataErrorMsg = `수량(Qty) 형식이 잘못되었습니다: "${qtyRes.raw}"`;
          }

          // [기능 4] Lv. 정합성 검사 (Level Validation)
          const inputLv = parseInt(getField("Lv.", "Level", "LV (Level)", "계층")) || 1;
          const calculatedLv = id.split('.').length;
          if (inputLv !== calculatedLv) {
            levelWarnings.push(`- ID [${id}]: 입력된 레벨(${inputLv})이 ID 구조(${id})에 따른 실제 레벨(${calculatedLv})과 불일치합니다. 엑셀에서 Lv. 값을 수정하세요.`);
          }
          const finalLv = calculatedLv; // 내부적으로는 ID 구조를 따름 (하지만 위 경고로 인해 차단됨)

          // ID Format Validation (No '0' allowed in segments, e.g. 1.0, 1.1.0)
          const idParts = id.split('.');
          if (idParts.some(part => parseInt(part) === 0)) {
              levelWarnings.push(`- ID [${id}]: PBS ID의 각 숫자는 1 이상이어야 합니다. (0 사용 불가)`);
          }

          // Redundancy Parsing
          const redVal = getField("Redundancy", "이중계 (Redundancy)", "이중계") || "N";
          let redStr = String(redVal).trim() || "N";
          const isRedundant = redStr.toUpperCase() !== "N";

          // Repairable Parsing
          const repairVal = getField("Repairable", "수리가능 (Repairable)", "수리가능") || "N";
          const repairStr = String(repairVal).trim().toUpperCase();
          const isRepairable = repairStr === "Y";
          const isReplaceable = repairStr === "R";

          if (!["Y", "N", "R"].includes(repairStr)) {
            levelWarnings.push(`- ID [${id}]: Repairable 값은 Y, N, R 중 하나여야 합니다. (입력값: ${repairStr})`);
          }

          let reqQty = 1;
          let redM = 1;
          let redN = 1;

          if (!isRedundant) {
            reqQty = qty;
            redM = qty;
            redN = 1;
          } else {
            const moonMatch = redStr.match(/^(\d+)\s*oo\s*(\d+)/i);
            if (moonMatch) {
              reqQty = parseInt(moonMatch[1]);
              redM = reqQty;
              redN = parseInt(moonMatch[2]);
              redStr = `${moonMatch[1]}oo${moonMatch[2]}`;

              // [기능 3] 상호 모순 검사 (1ooN 인데 Qty가 1인 경우 등)
              if (redN > qty) {
                levelWarnings.push(`- ID [${id}]: 이중계 설정(${redStr})의 전체 수량(${redN})이 입력된 수량(Qty: ${qty})보다 큽니다.`);
              }
            } else {
              reqQty = 1;
              redM = 1;
              redN = qty;
            }
          }

          // Lambda & MTTR Parsing
          const rawLambda = getField("Failure Rate(/h)", "Failure Rate (λ)", "Unit FR", "고장률", "Unit Failure Rate");
          const isLambdaBlank = (rawLambda === undefined || rawLambda === null || String(rawLambda).trim() === "");
          const lambdaRes = parseNum(rawLambda, 0);
          const lambdaVal = lambdaRes.val;
          
          // [기능 2] 값의 타당성 범위 가드레일 (FR) - Only if provided
          if (lambdaVal > 1.0) {
            levelWarnings.push(`- ID [${id}]: 고장률(${lambdaVal})이 비정상적으로 높습니다. 단위(/h)가 맞는지 확인하세요.`);
          }

          if (lambdaRes.error && rawLambda !== undefined) {
            dataError = true;
            dataErrorMsg = dataErrorMsg || `고장률(FR) 형식이 잘못되었습니다: "${lambdaRes.raw}"`;
          }

          const rawMTTR = getField("MTTR (h)", "MTTR", "수리시간");
          const isMTTRBlank = (rawMTTR === undefined || rawMTTR === null || String(rawMTTR).trim() === "");
          const mttrRes = parseNum(rawMTTR, 0);
          let mttr = mttrRes.val;

          // [기능 2] 값의 타당성 범위 가드레일 (MTTR)
          if (mttr > 8760) {
             levelWarnings.push(`- ID [${id}]: MTTR(${mttr}h)이 비정상적으로 깁니다. (1년 이상)`);
          }

          if (mttrRes.error && rawMTTR !== undefined) {
            dataError = true;
            dataErrorMsg = dataErrorMsg || `MTTR 형식이 잘못되었습니다: "${mttrRes.raw}"`;
          }
          if (!isRepairable && !isReplaceable) mttr = 0;

          // Item Name Extraction
          let rawItemName = getField(
            "Item", "품명", "항목", "명칭", "장치명", "부품명", "항목명", "장비명", "ITEM", "Item Name", "Description",
            "장비", "장치", "이름", "Name", "TITLE", "SUBJECT"
          );
          
          if (!rawItemName) {
            const exclusionList = ["id", "lv", "qty", "rate", "mttr", "fail", "redundancy", "repairable", "psb", "pbs", "lambda", "avail"];
            for (let [k, v] of Object.entries(item)) {
               const lowK = k.toLowerCase();
               if (!exclusionList.some(e => lowK.includes(e)) && v && v.toString().trim() !== "") {
                  rawItemName = v;
                  break;
               }
            }
          }
          
          const finalItemName = (rawItemName || "").toString().trim() || ("Item " + id);

          flatMap[id] = {
            ...item,
            id,
            Item: finalItemName,
            children: [],
            qty: qty,
            reqQty: reqQty,
            redM: redM,
            redN: redN,
            baseLambda: lambdaVal,
            lambda: lambdaVal,
            mttr: mttr,
            redundancy: isRedundant,
            redundancyStr: redStr,
            repairable: isRepairable,
            replaceable: isReplaceable,
            level: finalLv,
            calcError: dataError,
            calcErrorMsg: dataErrorMsg,
            _isLambdaBlank: isLambdaBlank,
            _isMTTRBlank: isMTTRBlank
          };
        });

        // 부모 자식 연결 및 [기능 1] 고립 노드(Orphan) 검사
        Object.values(flatMap).forEach((node) => {
          const parts = node.id.split(".");
          if (parts.length > 1) {
            const parentId = parts.slice(0, -1).join(".");
            if (flatMap[parentId]) {
              flatMap[parentId].children.push(node);
            } else {
              levelWarnings.push(`- ID [${node.id}]: 부모 항목 [${parentId}]이 존재하지 않거나 누락되었습니다.`);
            }
          }
        });

        // [기능 3] 추가 검증 (Leaf vs Parent)
        Object.values(flatMap).forEach((node) => {
          const isParent = node.children.length > 0;
          const isLeaf = !isParent;

          if (isParent) {
            // 상위 레벨(부모)은 고장률과 MTTR이 공란이어야 함 (사용자 실수 방지)
            if (!node._isLambdaBlank || !node._isMTTRBlank) {
              levelWarnings.push(`- ID [${node.id}]: 상위 항목(부모)은 고장률과 MTTR을 공란으로 두어야 합니다. (하위 항목에 의해 자동 계산됩니다)`);
            }
          } else {
            // 최하위 부품(Leaf) 검증
            if ((node.repairable || node.replaceable) && node.mttr <= 0) {
               levelWarnings.push(`- ID [${node.id}]: 최하위 부품이 수리 가능이나 MTTR이 0입니다.`);
            }
          }
        });

        // 모든 검사가 끝난 후 한꺼번에 리포트
        if (levelWarnings.length > 0) {
            const errorList = levelWarnings.join('\n');
            const summary = `⚠️ 데이터 검증 오류 및 경고 (총 ${levelWarnings.length}건)\n\n아래 오류들을 모두 수정한 후 다시 업로드해주세요.\n\n${errorList}`;
            
            // 만약 오류가 너무 많으면 alert 대신 콘솔도 안내
            if (levelWarnings.length > 15) {
                console.error("Full Error List:\n", errorList);
            }
            
            alert(summary);
            systemTree = null;
            renderUI();
            return false;
        }

        // 최상위 노드 찾기
        const roots = Object.values(flatMap).filter((node) => node.level === 1 || !node.id.includes('.'));
        
        // Create Virtual Root to allow viewing Level 1 item in RBD
        // Inherit Qty/Redundancy from the primary root item (first level 1 item)
        const primaryRoot = roots.length > 0 ? roots[0] : null;
        systemTree = {
            id: "ROOT_SYSTEM", // Internal ID
            Item: primaryRoot ? primaryRoot.Item : "System Overview",
            level: 0,
            children: roots,
            qty: 1, 
            reqQty: 1, 
            redundancy: false, 
            repairable: false,
            baseLambda: 0,
            lambda: 0,
            mttr: 0,
            a: 1
        };

        // 2. Bottom-Up 연산 실행
        calculate(systemTree);
        // console.log("🌳 Processed System Tree:", systemTree);

        // 3. DFS Traversal for Hierarchical Sorting (1 -> 1.1 -> 1.1.1)
        const sortedList = [];
        const traverse = (node) => {
          sortedList.push(node);
          if (node.children && node.children.length > 0) {
            // Sort children by ID numerically (e.g. 1.1, 1.2, 1.10)
            node.children.sort((a, b) => {
              return a.id.localeCompare(b.id, undefined, {
                numeric: true,
                sensitivity: "base",
              });
            });
            node.children.forEach((child) => traverse(child));
          }
        };

        // Start traversal from roots (Level 1)
        // roots was defined above as filtered by level === 1
        roots.sort((a, b) =>
          a.id.localeCompare(b.id, undefined, {
            numeric: true,
            sensitivity: "base",
          }),
        );
        roots.forEach((root) => traverse(root));

        // Update schemaData to match the sorted order for Excel export and UI
        schemaData = sortedList;

        // 4. 렌더링
        renderUI(sortedList);
        return true; // Success
      }

      // Combination Helper
      function nCr(n, r) {
        if (r < 0 || r > n) return 0;
        if (r === 0 || r === n) return 1;
        if (r > n / 2) r = n - r;
        let res = 1;
        for (let i = 1; i <= r; i++) {
          res = (res * (n - i + 1)) / i;
        }
        return res;
      }

      function calculate(node) {
        let unitLambda = 0;
        let unitMTTR = 0;

        if (!node.children || node.children.length === 0) {
          // --- CASE 1: Leaf Node ---
          // 기본 단위 값 = 입력값
          unitLambda = node.baseLambda || 0;
          unitMTTR = node.mttr || 0;
        } else {
          // --- CASE 2: Parent Node ---
          // 1. 자식 노드들 먼저 계산 (Bottom-Up)
          node.children.forEach((c) => {
            calculate(c);
            // 자식 오류 전파
            if (c.calcError) {
              node.calcError = true;
              node.calcErrorMsg = node.calcErrorMsg || `하위 항목(${c.id}: ${c.Item})에 오류가 있습니다. (${c.calcErrorMsg})`;
            }
          });

          // 2. 자식들을 하나의 시스템으로 합산 (Series 가정)
          // 상위 노드는 자식 부품들로 구성된 '1개의 시스템 단위'로 봅니다.
          let sumLambda = 0;
          let sumWeightedMTTR = 0;

          node.children.forEach((c) => {
            sumLambda += c.lambda;
            sumWeightedMTTR += c.lambda * c.mttr;
          });

          unitLambda = sumLambda;
          unitMTTR = sumLambda > 0 ? sumWeightedMTTR / sumLambda : 0;
        }

        // 상위 레벨의 '단위 고장률(Unit FR)'을 UI/엑셀에 표시하기 위해 저장
        node.baseLambda = unitLambda;

        // --- Apply Qty & Redundancy Logic (Common) ---
        // unitLambda/unitMTTR은 '1개 단위(Unit)'의 고장률/MTTR 입니다.
        // 여기에 해당 노드(Item)의 수량(Qty)과 리던던시(Redundancy)를 적용합니다.

        const isRedundant = node.redundancy;
        const n = node.qty || 1;
        const m = node.reqQty || 1;
        const repairable = node.repairable;
        const replaceable = node.replaceable;

        if (isRedundant && m > n) {
          // 논리적 오류: 필요 수량이 전체 수량보다 큼 (Impossible)
          node.lambda = 0;
          node.mttr = 0;
          node.a = 0;
          node.calcError = true;
          node.calcErrorMsg = `오류: 필요수량(${m})이 전체수량(${n})보다 많습니다.`;
          return;
        }

        // 결과 변수
        let finalLambda = 0;
        let finalMTTR = 0;

        if (!isRedundant) {
          // Series (Redundancy = N)
          // Total Lambda = Unit Lambda * Qty
          finalLambda = unitLambda * n;
          finalMTTR = unitMTTR;
        } else {
          // Redundant (m-out-of-n)
          if (repairable) {
            const mu = unitMTTR > 0 ? 1 / unitMTTR : 0;
            if (n === 2 && m === 1) {
              // 1oo2 Precise
              finalLambda =
                unitLambda > 0
                  ? (2 * Math.pow(unitLambda, 2)) / (3 * unitLambda + mu)
                  : 0;
            } else if (mu > 0) {
              let fact = 1;
              for (let i = m; i <= n; i++) fact *= i;
              finalLambda =
                (fact * Math.pow(unitLambda, n - m + 1)) / Math.pow(mu, n - m);
            } else {
              finalLambda = 0;
            }
            // MTTR for parallel repairable
            finalMTTR = unitMTTR / (n - m + 1);
          } else if (replaceable) {
             // Replaceable (C/R): Non-repairable MTBF + Replacement Time
             // 1. Calculate Lambda using Non-repairable formula
            let harmonicSum = 0;
            for (let i = m; i <= n; i++) harmonicSum += 1 / i;
            finalLambda =
              harmonicSum > 0 ? unitLambda / harmonicSum : unitLambda;
              
            // 2. MTTR = Replacement Time (Unit MTTR / Parallel Factor if simultaneous replacement possible, or just Unit MTTR?)
            // Assuming replacement is one-by-one or whole system swap -> Let's use logic:
            // "System is down for MTTR hours".
            // For 1oo2, failure means both failed. You replace system or both.
            // Let's use simple logic: MTTR = unitMTTR / (n-m+1) like repairable, or just unitMTTR.
            // User likely means "Time to swap the whole failing set".
            // Let's stick to the repairable MTTR logic for consistency (parallel recovery), 
            // OR if it's a "System Swap", usually it's constant time regardless of how many failed.
            // Let's apply: finalMTTR = unitMTTR (Input value is 'System Swap Time')
            finalMTTR = unitMTTR; 
            
          } else {
            // Non-repairable m-out-of-n
            let harmonicSum = 0;
            for (let i = m; i <= n; i++) harmonicSum += 1 / i;
            finalLambda =
              harmonicSum > 0 ? unitLambda / harmonicSum : unitLambda;
            finalMTTR = 0;
          }
        }

        node.lambda = finalLambda;
        node.mttr = finalMTTR;

        // Availability
        const mtbf = node.lambda > 0 ? 1 / node.lambda : 0;
        if (mtbf > 0 || node.mttr > 0) {
          node.a = mtbf / (mtbf + node.mttr);
        } else {
          node.a = 1.0;
        }
      }

      // Analysis Results Engine
      function renderUI(allNodes = schemaData) {
        // Default to schemaData if not provided
        console.log("renderUI called with", allNodes.length, "nodes");
        // Update file status
        const analysisTime = document.getElementById("analysisTime");
        if (analysisTime)
          analysisTime.innerText = `분석 완료: ${new Date().toLocaleTimeString()}`;

        // Table
        const tbody = document.getElementById("dataTableBody");
        if (!tbody) return;

        tbody.innerHTML = allNodes
          .sort((a, b) => compareIds(a.id, b.id))
          .map((n) => {
            // Unit FR
            const unitLambdaVal = n.baseLambda || 0;
            const displayLambda = unitLambdaVal.toExponential(4);

            // MTTR Logic: Parent -> Calculated, Leaf -> Input
            const isParent = n.children && n.children.length > 0;
            let displayMttr = "0.00";
            if (isParent) {
              displayMttr = (n.mttr || 0).toFixed(2);
            } else {
              const rawInputMttr = n["MTTR (h)"] || n["MTTR"] || 0;
              displayMttr = (parseFloat(rawInputMttr) || 0).toFixed(2);
            }

            const mtbf = n.lambda > 0 ? 1 / n.lambda : 0;
            const mtbfFormatted =
              mtbf > 0
                ? mtbf.toLocaleString("en-US", { maximumFractionDigits: 0 })
                : "-";

            // Redundancy Display: Use saved string or fallback
            let redundancyText = n.redundancy ? n.redundancyStr || "Y" : "N";

            const isError = n.calcError === true;
            const errorMsg = (n.calcErrorMsg || "상세 원인이 없습니다.")
                                .replace(/"/g, "&quot;")
                                .replace(/'/g, "&apos;");
            const alertMsg = (n.calcErrorMsg || "상세 원인이 없습니다.")
                                .replace(/'/g, "\\'")
                                .replace(/"/g, "&quot;");

            const redundancyDisplay = isError
              ? `<span class="text-red-600 font-bold cursor-pointer underline decoration-dotted" title="${errorMsg}" onclick="alert('${alertMsg}')">계산불가</span>`
              : redundancyText;

            const availDisplay = isError
                ? ""
                : (!n.repairable && !n.replaceable)
                    ? "N/A" 
                    : n.a !== undefined
                    ? (n.a * 100).toFixed(4) + "%"
                    : "-";

            // 계층 구조: 인덴트 및 토글 버튼
            const indent = (n.level - 1) * 24; // 레벨당 24px 인덴트
            const toggleBtn = isParent
              ? `<button onclick="toggleRow('${n.id}', event)" class="toggle-btn inline-flex items-center justify-center w-5 h-5 rounded hover:bg-slate-200 transition-colors mr-2">
                         <span class="toggle-icon text-xs font-bold">${collapsedNodes.has(n.id) ? "+" : "−"}</span>
                       </button>`
              : `<span class="inline-block w-5 mr-2"></span>`;

            // Parent ID 계산 (1.2.3 -> 1.2)
            const parentId = n.id.includes(".")
              ? n.id.split(".").slice(0, -1).join(".")
              : "";

            // Style Unified
            const baseText = "text-sm font-medium text-slate-700";
            const monoText = "text-sm font-mono text-slate-700";
            const ynStyleY = "text-sm font-bold text-blue-600";
            const ynStyleN = "text-sm font-bold text-slate-400"; // 회색

            // Determine if row should be hidden
            let displayStyle = "";
            let currentNode = n;
            while (currentNode && currentNode.id !== systemTree.id) {
              const parentId = currentNode.id.split(".").slice(0, -1).join(".");
              if (collapsedNodes.has(parentId)) {
                displayStyle = "display: none;";
                break;
              }
              // Find parent node object
              currentNode = allNodes.find((node) => node.id === parentId);
            }

            return `
                <tr class="ram-row hover:bg-slate-50 transition-colors" 
                    data-node-id="${n.id}" 
                    data-parent-id="${parentId}" 
                    data-level="${n.level}"
                    style="${displayStyle}">
                    <td class="py-4 px-4 font-mono text-sm font-bold text-slate-700 border-r border-slate-100" style="padding-left: ${indent + 16}px;">
                        ${toggleBtn}${n.id}
                    </td>
                    <td class="py-4 px-4 text-center border-r border-slate-100"><span class="px-2 py-1 rounded-lg bg-slate-100 text-xs font-black text-slate-600">${n.level}</span></td>
                    <td class="py-4 px-4 font-semibold text-sm text-slate-800 border-r border-slate-100 cursor-pointer hover:text-indigo-600" onclick="generateRBDAuto('${parentId}', '${n.id}')">${n.Item}</td>
                    
                    <td class="py-4 px-4 text-center border-r border-slate-100 ${!isError && n.redundancy ? ynStyleY : ynStyleN}">${redundancyDisplay}</td>
                    <td class="py-4 px-4 text-center border-r border-slate-100 ${!isError && (n.repairable || n.replaceable) ? ynStyleY : ynStyleN}">
                        ${isError ? "" : (n.repairable ? "Y" : (n.replaceable ? "<span class='text-green-600'>R</span>" : "N"))}
                    </td>
                    <td class="py-4 px-4 text-center ${monoText} font-bold border-r border-slate-100">${isError ? "" : n.qty}</td>
                    <td class="py-4 px-4 text-right ${monoText} font-bold border-r border-slate-100">${isError ? "" : displayLambda}</td>
                    <td class="py-4 px-4 text-right ${monoText} font-bold border-r border-slate-100">${isError ? "" : displayMttr}</td>
                    <td class="py-4 px-4 text-right ${monoText} font-bold border-r border-slate-100">${isError ? "" : n.lambda.toExponential(4)}</td>
                    <td class="py-4 px-4 text-right ${monoText} font-bold border-r border-slate-100">${isError ? "" : mtbfFormatted}</td>
                    <td class="py-4 px-4 text-right ${monoText} font-bold">${availDisplay}</td>
                </tr>
                `;
          })
          .join("");

        // Initial RBD Generation (Main View)
        generateRBDAuto();

        // Re-bind resizable columns
        initResizableColumns();
      }

      function expandAll() {
        collapsedNodes.clear();
        renderUI();
      }

      function collapseAll() {
        collapsedNodes.clear(); // Clear first to ensure all are visible before collapsing
        const traverse = (node) => {
          if (node.children && node.children.length > 0) {
            collapsedNodes.add(node.id);
            node.children.forEach(traverse);
          }
        };
        if (systemTree) traverse(systemTree);
        renderUI();
      }

      // 행 토글 함수
      function toggleRow(nodeId, event) {
        event.stopPropagation();

        const toggleBtn = event.currentTarget;
        const toggleIcon = toggleBtn.querySelector(".toggle-icon");
        const willCollapse = toggleIcon.textContent === "−"; // 현재 펼쳐져 있으면 접을 예정

        // 모든 행 가져오기
        const allRows = document.querySelectorAll(".ram-row");

        // 직접 자식만 찾기 (손자는 포함하지 않음)
        const directChildren = [];
        allRows.forEach((row) => {
          if (row.dataset.parentId === nodeId) {
            directChildren.push(row);
          }
        });

        // 모든 자손 찾기 (재귀)
        function findAllDescendants(parentId) {
          const descendants = [];
          allRows.forEach((row) => {
            if (row.dataset.parentId === parentId) {
              descendants.push(row);
              descendants.push(...findAllDescendants(row.dataset.nodeId));
            }
          });
          return descendants;
        }

        if (willCollapse) {
          // 접기: 모든 자손 숨김
          toggleIcon.textContent = "+";
          const allDescendants = findAllDescendants(nodeId);
          allDescendants.forEach((row) => {
            row.style.display = "none";
            // 하위 토글 버튼을 펼쳐진 상태(−)로 리셋
            const childToggle = row.querySelector(".toggle-icon");
            if (childToggle) {
              childToggle.textContent = "−";
            }
          });
        } else {
          // 펼치기: 직접 자식만 표시
          toggleIcon.textContent = "−";
          directChildren.forEach((row) => {
            row.style.display = "";
          });
        }
      }

      function initResizableColumns() {
        const table = document.querySelector(".resizable-table");
        const cols = table.querySelectorAll("th");

        cols.forEach((col) => {
          const resizer = col.querySelector(".resizer");
          if (!resizer) return;

          let startX, startWidth;

          // 마우스 드래그로 열 크기 조절
          resizer.addEventListener("mousedown", (e) => {
            startX = e.pageX;
            startWidth = col.offsetWidth;
            resizer.classList.add("resizing");

            const onMouseMove = (e) => {
              const width = startWidth + (e.pageX - startX);
              if (width >= 50) {
                // 최소 너비 50px
                col.style.width = width + "px";
              }
            };

            const onMouseUp = () => {
              resizer.classList.remove("resizing");
              document.removeEventListener("mousemove", onMouseMove);
              document.removeEventListener("mouseup", onMouseUp);
            };

            document.addEventListener("mousemove", onMouseMove);
            document.addEventListener("mouseup", onMouseUp);
          });

          // 더블클릭으로 자동 크기 조절
          resizer.addEventListener("dblclick", () => {
            // 헤더와 모든 셀의 콘텐츠 너비 측정
            const colIndex = Array.from(col.parentElement.children).indexOf(
              col,
            );
            const rows = table.querySelectorAll("tbody tr");

            // 임시 측정용 요소 생성
            const measurer = document.createElement("span");
            measurer.style.visibility = "hidden";
            measurer.style.position = "absolute";
            measurer.style.whiteSpace = "nowrap";
            measurer.style.font = window.getComputedStyle(col).font;
            document.body.appendChild(measurer);

            let maxWidth = 0;

            // 헤더 너비 측정
            measurer.textContent = col.textContent;
            maxWidth = Math.max(maxWidth, measurer.offsetWidth);

            // 각 행의 해당 열 너비 측정
            rows.forEach((row) => {
              const cell = row.children[colIndex];
              if (cell) {
                measurer.textContent = cell.textContent;
                maxWidth = Math.max(maxWidth, measurer.offsetWidth);
              }
            });

            document.body.removeChild(measurer);

            // 패딩 추가 (각 셀의 px-4 = 16px * 2 = 32px)
            const finalWidth = maxWidth + 32 + 20; // 여유 공간 추가
            col.style.width = finalWidth + "px";
          });
        });
      }

      function showRBDForItem(nodeId) {
        // Generate RBD for the clicked item
        generateRBDAuto(nodeId);

        // Scroll to RBD diagram
        document
          .getElementById("rbdCanvas")
          .scrollIntoView({ behavior: "smooth", block: "center" });
      }

      let currentViewNodeId = null;
      // let clickableNodes = new Map(); // Store node_id -> PSB_id mapping // No longer needed



      function showInspector(id) {
        const inspector = document.getElementById("inspector");
        const content = document.getElementById("inspectorContent");
        content.innerHTML = `<p class="text-sm font-bold text-slate-600">ID: ${id} <br><span class="text-xs font-normal">상세 정보는 테이블 행을 클릭하세요.</span></p>`;
        inspector.classList.remove("hidden");
      }

      function downloadTemplate() {
        const schema = [
          // Level 1: System
          { "PBS ID": "1", "Lv.": 1, "Item": "🚀 Comprehensive RAM System", "Redundancy": "N", "Repairable": "Y", "Total Qty": 1, "Failure Rate(/h)": "", "MTTR (h)": "" },
          
          // 📦 Single Logic Group & children
          { "PBS ID": "1.1", "Lv.": 2, "Item": "📦 Single Logic Types (단일계 유형)", "Redundancy": "N", "Repairable": "Y", "Total Qty": 1, "Failure Rate(/h)": "", "MTTR (h)": "" },
          { "PBS ID": "1.1.1", "Lv.": 3, "Item": "Item A (단일 - 수리가능)", "Redundancy": "N", "Repairable": "Y", "Total Qty": 1, "Failure Rate(/h)": 1.0e-5, "MTTR (h)": 24 },
          { "PBS ID": "1.1.2", "Lv.": 3, "Item": "Item B (단일 - 수리불가)", "Redundancy": "N", "Repairable": "N", "Total Qty": 1, "Failure Rate(/h)": 5.0e-6, "MTTR (h)": 0 },
          { "PBS ID": "1.1.3", "Lv.": 3, "Item": "Item C (단일 - 단순교체)", "Redundancy": "N", "Repairable": "R", "Total Qty": 1, "Failure Rate(/h)": 8.0e-6, "MTTR (h)": 4 },

          // 🔄 Parallel Logic Group & children
          { "PBS ID": "1.2", "Lv.": 2, "Item": "🔄 Parallel Logic Types (병렬/잉여계 유형)", "Redundancy": "N", "Repairable": "Y", "Total Qty": 1, "Failure Rate(/h)": "", "MTTR (h)": "" },
          { "PBS ID": "1.2.1", "Lv.": 3, "Item": "Subsystem C (1oo2 - 수리가능)", "Redundancy": "1oo2", "Repairable": "Y", "Total Qty": 2, "Failure Rate(/h)": 2.0e-5, "MTTR (h)": 12 },
          { "PBS ID": "1.2.2", "Lv.": 3, "Item": "Subsystem D (1oo2 - 수리불가)", "Redundancy": "1oo2", "Repairable": "N", "Total Qty": 2, "Failure Rate(/h)": 1.5e-5, "MTTR (h)": 0 },
          { "PBS ID": "1.2.3", "Lv.": 3, "Item": "Subsystem E (1oo2 - 단순교체)", "Redundancy": "1oo2", "Repairable": "R", "Total Qty": 2, "Failure Rate(/h)": 1.2e-5, "MTTR (h)": 2 },
          { "PBS ID": "1.2.4", "Lv.": 3, "Item": "Subsystem F (1oo3 - 수리가능)", "Redundancy": "1oo3", "Repairable": "Y", "Total Qty": 3, "Failure Rate(/h)": 3.0e-5, "MTTR (h)": 10 },

          // ⚖️ Voting Logic Group & children
          { "PBS ID": "1.3", "Lv.": 2, "Item": "⚖️ Voting Logic Types (다수결/보팅 유형)", "Redundancy": "N", "Repairable": "Y", "Total Qty": 1, "Failure Rate(/h)": "", "MTTR (h)": "" },
          { "PBS ID": "1.3.1", "Lv.": 3, "Item": "Module G (2oo3 - 수리가능)", "Redundancy": "2oo3", "Repairable": "Y", "Total Qty": 3, "Failure Rate(/h)": 4.0e-5, "MTTR (h)": 20 },
          { "PBS ID": "1.3.2", "Lv.": 3, "Item": "Module H (2oo3 - 수리불가)", "Redundancy": "2oo3", "Repairable": "N", "Total Qty": 3, "Failure Rate(/h)": 3.5e-5, "MTTR (h)": 0 },
          { "PBS ID": "1.3.3", "Lv.": 3, "Item": "Module I (2oo3 - 단순교체)", "Redundancy": "2oo3", "Repairable": "R", "Total Qty": 3, "Failure Rate(/h)": 3.2e-5, "MTTR (h)": 5 },
          { "PBS ID": "1.3.4", "Lv.": 3, "Item": "Module J (2oo4 - 수리가능)", "Redundancy": "2oo4", "Repairable": "Y", "Total Qty": 4, "Failure Rate(/h)": 5.0e-5, "MTTR (h)": 15 },
        ];
        const ws = XLSX.utils.json_to_sheet(schema);

        // 엑셀 서식 적용
        applyExcelStyling(ws, schema);

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "RAM_Template");
        XLSX.writeFile(wb, "RAM_Template.xlsx");
      }

      // 엑셀 서식 적용 헬퍼 함수
      function applyExcelStyling(ws, data) {
        // 1. 컬럼 자동 맞춤
        const cols = [];
        const headers = Object.keys(data[0]);

        headers.forEach((header, colIndex) => {
          let maxLen = header.length;
          data.forEach((row) => {
            const cellValue = String(row[header] || "");
            maxLen = Math.max(maxLen, cellValue.length);
          });
          const hasKorean = /[ㄱ-ㅎ|ㅏ-ㅣ|가-힣]/.test(header);
          const width = hasKorean ? maxLen * 2.2 : maxLen * 1.2;
          cols.push({ wch: Math.max(width, 10) });
        });
        ws["!cols"] = cols;

        // 2. 셀 스타일 적용
        const range = XLSX.utils.decode_range(ws["!ref"]);

        // 헤더 스타일
        for (let C = range.s.c; C <= range.e.c; ++C) {
          const headerCell = XLSX.utils.encode_cell({ r: 0, c: C });
          if (!ws[headerCell]) continue;

          ws[headerCell].s = {
            fill: { fgColor: { rgb: "D3D3D3" } },
            font: { bold: true, sz: 11 },
            alignment: { horizontal: "center", vertical: "center" },
            border: {
              top: { style: "thin", color: { rgb: "000000" } },
              bottom: { style: "thin", color: { rgb: "000000" } },
              left: { style: "thin", color: { rgb: "000000" } },
              right: { style: "thin", color: { rgb: "000000" } },
            },
          };
        }

        // 데이터 스타일
        const dataHeaders = Object.keys(data[0]);

        // Center Align
        const centerAlignCols = ["Lv.", "Redundancy", "Repairable", "Level"];
        const centerAlignIndices = centerAlignCols
          .map((col) => dataHeaders.indexOf(col))
          .filter((idx) => idx !== -1);

        // Right Align (Numbers)
        const rightAlignCols = [
          "Qty",
          "Total Qty",
          "Unit FR",
          "Failure Rate(/h)",
          "Unit FR(/h)",
          "MTTR",
          "MTTR (h)",
          "MTTR(h)",
          "Total FR",
          "Total FR(/h)",
          "Total MTBF",
          "Total MTBF(h)",
          "Availability",
        ];
        const rightAlignIndices = rightAlignCols
          .map((col) => dataHeaders.indexOf(col))
          .filter((idx) => idx !== -1);

        // Scientific Notation
        const sciNotationCols = [
          "Unit FR",
          "Failure Rate(/h)",
          "Total FR",
          "Unit FR(/h)",
          "Total FR(/h)",
        ];
        const sciNotationIndices = sciNotationCols
          .map((col) => dataHeaders.indexOf(col))
          .filter((idx) => idx !== -1);

        // Percentage
        const percentCols = ["Availability"];
        const percentIndices = percentCols
          .map((col) => dataHeaders.indexOf(col))
          .filter((idx) => idx !== -1);

        // Thousands Separator
        const thousandsCols = ["Total MTBF", "Total MTBF(h)"];
        const thousandsIndices = thousandsCols
          .map((col) => dataHeaders.indexOf(col))
          .filter((idx) => idx !== -1);

        // Decimal (0.00)
        const decimalTwoCols = ["MTTR", "MTTR(h)", "MTTR (h)"];
        const decimalTwoIndices = decimalTwoCols
          .map((col) => dataHeaders.indexOf(col))
          .filter((idx) => idx !== -1);

        for (let R = range.s.r + 1; R <= range.e.r; ++R) {
          for (let C = range.s.c; C <= range.e.c; ++C) {
            const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
            if (!ws[cellAddress]) ws[cellAddress] = { t: "s", v: "" };

            let horizontalAlign = "left";
            if (centerAlignIndices.includes(C)) horizontalAlign = "center";
            else if (rightAlignIndices.includes(C)) horizontalAlign = "right";

            const cellStyle = {
              border: {
                top: { style: "thin", color: { rgb: "CCCCCC" } },
                bottom: { style: "thin", color: { rgb: "CCCCCC" } },
                left: { style: "thin", color: { rgb: "CCCCCC" } },
                right: { style: "thin", color: { rgb: "CCCCCC" } },
              },
              alignment: { vertical: "center", horizontal: horizontalAlign },
            };

            if (sciNotationIndices.includes(C)) cellStyle.numFmt = "0.0000E+00";
            if (percentIndices.includes(C)) cellStyle.numFmt = "0.0000%";
            if (thousandsIndices.includes(C)) cellStyle.numFmt = "#,##0";
            if (decimalTwoIndices.includes(C)) cellStyle.numFmt = "0.00";

            ws[cellAddress].s = cellStyle;
          }
        }
      }

      function downloadReport() {
        if (!systemTree || !systemTree.children) {
          alert("먼저 데이터를 업로드하거나 계산을 수행해주세요.");
          return;
        }

        // 1. Traverse and Collect Data (Sorted by ID)
        const rows = [];
        const traverse = (node) => {
          rows.push(node);
          if (node.children) {
            // Sort by ID naturally
            const sorted = [...node.children].sort((a, b) =>
              a.id.localeCompare(b.id, undefined, { numeric: true }),
            );
            sorted.forEach(traverse);
          }
        };
        traverse(systemTree);

        // 2. Map to Report Schema (Same as Screen)
        const reportData = rows
          .filter((n) => n.id !== "ROOT_SYSTEM") // Internal Root 제외
          .map((n) => {
            // MTTR Logic
            const isParent = n.children && n.children.length > 0;
            let mttrVal = 0;
            if (isParent) {
              mttrVal = n.mttr || 0;
            } else {
              const rawInputMttr = n["MTTR (h)"] || n["MTTR"] || 0;
              mttrVal = parseFloat(rawInputMttr) || 0;
            }

            // Redundancy Text
            const redundancyText = n.redundancy ? n.redundancyStr || "Y" : "N";

            return {
              "PBS ID": n.id,
              "Lv.": n.level,
              Item: n.Item,
              Redundancy: redundancyText,
              Repairable: n.replaceable ? "R" : (n.repairable ? "Y" : "N"),
              Qty: n.qty,
              "Unit FR(/h)": n.baseLambda || 0,
              "MTTR(h)": mttrVal,
              "Total FR(/h)": n.calcError ? "-" : n.lambda,
              "Total MTBF(h)": n.calcError
                ? "-"
                : n.lambda > 0
                  ? 1 / n.lambda
                  : 0,
              Availability: n.calcError
                ? "계산불가"
                : (!n.repairable && !n.replaceable)
                  ? "N/A"
                  : n.a,
              Remark: n.calcErrorMsg || "",
            };
          });

        // 3. Create Worksheet
        const ws = XLSX.utils.json_to_sheet(reportData);
        // 3. Styling & Download
        applyExcelStyling(ws, reportData);

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "RAM_Analysis_Report");

        const filename =
          "RAM_Analysis_Report_" +
          new Date().toISOString().slice(0, 10) +
          ".xlsx";
        XLSX.writeFile(wb, filename);
      }

      // Global Zoom State & Functions
      // rbdZoomLevel declared at top

      window.updateRBDZoom = function () {
        const canvas = document.getElementById("rbdCanvas");
        const zoomText = document.getElementById("zoomLevelText");

        if (canvas && canvas.firstElementChild) {
          const content = document.getElementById("rbdContainer");
          if (content) {
            // Use CSS 'zoom' for Fluid Reflow + Scaling
            content.style.zoom = rbdZoomLevel;
            content.style.transform = "none";
            
            // Force browser to recalculate layout immediately to avoid "broken" transitions
            const _reflow = content.offsetHeight;
          }
        }

        if (zoomText) {
          zoomText.innerText = `${Math.round(rbdZoomLevel * 100)}%`;
        }

        // Force redraw of connectors after zoom limits connection drift
        requestAnimationFrame(() => {
          if (window.drawConnectors) window.drawConnectors();
        });
      };

      // Helper function to update RBD fullscreen button text
      window.updateRBDFullscreenButton = function () {
        const rbdCard = document.querySelector(".card:has(#rbdCanvas)");
        const btn = document.getElementById("rbdFullscreenBtn");
        if (rbdCard && btn) {
          const isFull = rbdCard.classList.contains("view-fullscreen");
          btn.innerHTML = isFull ? "📺 초기화면" : "📺 전체화면";
        }
      };

      window.toggleRBDFullscreen = function () {
        const rbdCard = document.querySelector(".card:has(#rbdCanvas)");
        if (!rbdCard) return;

        const isFull = rbdCard.classList.toggle("view-fullscreen");

        // Adjust canvas height when toggling
        const canvas = document.getElementById("rbdCanvas");
        if (isFull) {
          canvas.style.height = "calc(100vh - 120px)";
          document.body.style.overflow = "hidden"; // Prevent body scroll
        } else {
          canvas.style.height = "";
          document.body.style.overflow = "";
        }

        // Redraw connectors to fit new size
        requestAnimationFrame(() => {
          if (window.drawConnectors) window.drawConnectors();
        });

        // Update Button Text using helper function
        window.updateRBDFullscreenButton();
      };

      window.toggleRAMFullscreen = function () {
        const ramCard = document.getElementById("ramCard");
        const btn = document.getElementById("ramFullscreenBtn");
        if (!ramCard) return;

        const isFull = ramCard.classList.toggle("view-fullscreen");

        if (isFull) {
          document.body.style.overflow = "hidden";
          btn.innerHTML = "📺 초기화면";
        } else {
          document.body.style.overflow = "";
          btn.innerHTML = "📺 전체화면";
        }
      };

      // ESC Key Listener for Fullscreen Exit
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          // 1. Check RBD Fullscreen
          const rbdCard = document.querySelector(".card:has(#rbdCanvas)");
          if (rbdCard && rbdCard.classList.contains("view-fullscreen")) {
            window.toggleRBDFullscreen();
          }

          // 2. Check RAM Analysis Fullscreen
          const ramCard = document.getElementById("ramCard");
          if (ramCard && ramCard.classList.contains("view-fullscreen")) {
            window.toggleRAMFullscreen();
          }
        }
      });

      window.zoomIn = function () {
        rbdZoomLevel = Math.min(rbdZoomLevel + 0.1, 3.0); // Max 300%
        updateRBDZoom();
      };

      window.zoomOut = function () {
        rbdZoomLevel = Math.max(rbdZoomLevel - 0.1, 0.2); // Min 20%
        updateRBDZoom();
      };

      window.resetZoom = function () {
        rbdZoomLevel = 1.0;
        updateRBDZoom();
      };

      // Initialize Zoom Wheel Listener
      const rbdCanvasEl = document.getElementById("rbdCanvas");
      if (rbdCanvasEl && !rbdCanvasEl.hasAttribute("data-zoom-listener")) {
        rbdCanvasEl.addEventListener(
          "wheel",
          (e) => {
            if (e.ctrlKey) {
              e.preventDefault();
              if (e.deltaY < 0) window.zoomIn();
              else window.zoomOut();
            }
          },
          { passive: false },
        );
        rbdCanvasEl.setAttribute("data-zoom-listener", "true");
      }

      window.exportRBD = function () {
        const content = document.getElementById("rbdContainer");

        if (!content) {
          alert("출력할 RBD 도면이 없습니다. (No content found)");
          return;
        }

        // Capture with high fidelity and enforced margins
        html2canvas(content, {
          scale: 3, // High resolution for print
          backgroundColor: "#ffffff",
          logging: false,
          useCORS: true,
          allowTaint: true,
          onclone: (clonedDoc) => {
            const original = document.getElementById("rbdContainer");
            const clonedContent = clonedDoc.getElementById("rbdContainer");
            if (clonedContent && original) {
              // 1. 레이아웃 유지: 원본의 너비와 높이를 그대로 고정
              // fit-content를 쓰면 줄바꿈이 달라져서 선(SVG)과 카드 위치가 어긋남
              clonedContent.style.width = original.scrollWidth + "px";
              clonedContent.style.height = original.scrollHeight + "px";

              // 2. 줌 리셋 및 여백
              clonedContent.style.zoom = "1";
              clonedContent.style.transform = "none";
              clonedContent.style.padding = "100px"; // 여백 추가 (너비 고정 상태라 안전)
              clonedContent.style.margin = "0 auto";

              // 3. SVG 설정
              const svg = clonedContent.querySelector("svg");
              if (svg) {
                svg.style.overflow = "visible";
                svg.style.width = "100%";
                svg.style.height = "100%";
                svg.style.top = "0";
                svg.style.left = "0";
              }
            }
          },
        })
          .then((canvas) => {
            const link = document.createElement("a");
            link.download = `RBD_Diagram_${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.png`;
            link.href = canvas.toDataURL("image/png");
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          })
          .catch((err) => {
            console.error("Export failed:", err);
            alert("이미지 저장 중 오류가 발생했습니다.\n" + err.message);
          });
      };

      // ═════════════════════════════════════════════════════════════════════
      //  RBD ENGINE - RESTORED TO STABLE STATE (Step 539)
      // ═════════════════════════════════════════════════════════════════════

      // 1. Export Function (High Fidelity Print with 100px Margins)
      window.exportRBD = function () {
        const content = document.getElementById("rbdContainer");
        if (!content) {
          alert("출력할 RBD 도면이 없습니다.");
          return;
        }

        // Global Print Constant
        const MARGIN = 100;

        // Calculate size including margins
        // Use scrollWidth to capture full content including pure HTML/CSS layout
        const width = container.scrollWidth;
        const height = container.scrollHeight;

        html2canvas(container, {
          scale: 3, // High Resolution (3x)
          useCORS: true,
          backgroundColor: "#ffffff",
          width: width,
          height: height,
          windowWidth: document.documentElement.scrollWidth,
          windowHeight: document.documentElement.scrollHeight,
          onclone: (clonedDoc) => {
            const clonedContainer = clonedDoc.getElementById("rbdContainer");
            if (clonedContainer) {
              clonedContainer.style.transform = "none";
              clonedContainer.style.overflow = "visible";
              clonedContainer.style.padding = `${MARGIN}px`;
              clonedContainer.style.background = "#ffffff";
              // Ensure it fits content
              clonedContainer.style.width = "fit-content";
              clonedContainer.style.height = "fit-content";
            }
          },
        })
          .then((canvas) => {
            // Restore state
            container.style.transform = originalTransform;
            container.style.overflow = originalOverflow;

            // Download
            const link = document.createElement("a");
            link.download = `RBD_Analysis_${new Date().getTime()}.png`;
            link.href = canvas.toDataURL("image/png");
            link.click();
          })
          .catch((err) => {
            console.error("Export Error:", err);
            container.style.transform = originalTransform;
            container.style.overflow = originalOverflow;
            alert("Export Failed: " + err.message);
          });
      };

      // 2. Connector Logic (SVG S-Curve)
      // 2. Connector Logic (Refined Orthogonal S-Curve)
      function drawConnectors() {
        const container = document.getElementById("rbdContainer");
        const svg = document.getElementById("rbdConnectors");
        const nodesDiv = document.getElementById("rbdNodes");
        if (!container || !svg || !nodesDiv) return;

        // Ensure lines are crisp at any zoom level
        svg.setAttribute("shape-rendering", "geometricPrecision");

        // CRITIAL: Temporarily hide SVG to allow container to shrink
        // If SVG maintains width, the container won't shrink, preventing reflow
        svg.style.display = "none";

        // Allow browser layout engine to catch up (Reflow)
        // Reading offsetWidth forces reflow calculation
        const _triggerReflow = container.offsetWidth;

        // Calculate new dimensions based on reflowed content
        const scrollWidth = Math.max(
          container.scrollWidth,
          nodesDiv.scrollWidth + 200,
        );
        const scrollHeight = Math.max(
          container.scrollHeight,
          nodesDiv.scrollHeight + 200,
        );

        // Restore SVG
        svg.style.display = "block";
        svg.setAttribute("width", scrollWidth);
        svg.setAttribute("height", scrollHeight);
        svg.setAttribute("viewBox", `0 0 ${scrollWidth} ${scrollHeight}`);

        // Clear old paths
        svg.innerHTML = "";

        // Arrow Marker
        const defs = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "defs",
        );
        const marker = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "marker",
        );
        marker.setAttribute("id", "arrowhead");
        marker.setAttribute("markerWidth", "10");
        marker.setAttribute("markerHeight", "7");
        marker.setAttribute("refX", "9");
        marker.setAttribute("refY", "3.5");
        marker.setAttribute("orient", "auto");
        const polygon = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "polygon",
        );
        polygon.setAttribute("points", "0 0, 10 3.5, 0 7");
        polygon.setAttribute("fill", "#94a3b8");
        marker.appendChild(polygon);
        defs.appendChild(marker);
        svg.appendChild(defs);

        const nodes = Array.from(document.querySelectorAll(".rbd-node"));
        if (nodes.length < 2) return;

        // --- Robust Row Detection (Zoom Invariant) ---
        const contRect = container.getBoundingClientRect();
        const scale =
          typeof rbdZoomLevel !== "undefined" && rbdZoomLevel
            ? rbdZoomLevel
            : 1.0;

        const rows = [];
        nodes.forEach((el) => {
          const rect = el.getBoundingClientRect();
          // Get unscaled center Y relative to container top
          const centerY = (rect.top + rect.height / 2 - contRect.top) / scale;

          let foundRow = rows.find(
            (r) => Math.abs(r.avgCenterY - centerY) < 30,
          );
          if (!foundRow) {
            foundRow = {
              avgCenterY: centerY,
              els: [],
              top: Infinity,
              bottom: -Infinity,
            };
            rows.push(foundRow);
          }
          foundRow.els.push(el);
          // Track bounds in unscaled coordinates
          const unscaledTop = (rect.top - contRect.top) / scale;
          const unscaledBottom = (rect.bottom - contRect.top) / scale;
          foundRow.top = Math.min(foundRow.top, unscaledTop);
          foundRow.bottom = Math.max(foundRow.bottom, unscaledBottom);
        });
        // Sort rows by vertical position
        rows.sort((a, b) => a.avgCenterY - b.avgCenterY);
        // Assign sequential IDs for lookup
        rows.forEach((r, idx) => (r.id = idx));

        // Helper: Get Anchor Points for a Node (Left/Right centers of inner cards)
        const getAnchors = (nodeEl) => {
          // Select cards OR start/end circles OR voting gates (.w-14). Note: rbd-card class added in generateRBDAuto
          const cards = Array.from(nodeEl.querySelectorAll(".rbd-card, .w-16, .w-14"));
          const contRect = container.getBoundingClientRect();

          // Ensure zoom level is valid
          const scale =
            typeof rbdZoomLevel !== "undefined" && rbdZoomLevel
              ? rbdZoomLevel
              : 1.0;

          if (cards.length === 0) return [];

          const points = cards.map((card) => {
            const rect = card.getBoundingClientRect();

            // Calculate relative position accounting for Zoom Scale
            const top = (rect.top - contRect.top) / scale + container.scrollTop;
            const left =
              (rect.left - contRect.left) / scale + container.scrollLeft;
            const width = rect.width / scale;
            const height = rect.height / scale;

            return {
              left: { x: left - 5, y: top + height / 2 }, // 5px Marker Margin
              right: { x: left + width, y: top + height / 2 },
              rect: { x: left, y: top, w: width, h: height },
            };
          });
          return points;
        };

        let pathData = "";

        for (let i = 0; i < nodes.length - 1; i++) {
          const currEl = nodes[i];
          const nextEl = nodes[i + 1];

          const currAnchors = getAnchors(currEl);
          const nextAnchors = getAnchors(nextEl);

          if (currAnchors.length === 0 || nextAnchors.length === 0) continue;

          // Determine Layout (Single vs Multi)
          const isCurrParallel = currAnchors.length > 1;
          const isNextParallel = nextAnchors.length > 1;

          // Coordinates
          const firstSource = currAnchors[0].right;
          const firstTarget = nextAnchors[0].left;

          // Check for Line Break (different row grouping via Y centers)
          const sRect = currEl.getBoundingClientRect();
          const tRect = nextEl.getBoundingClientRect();
          const isLineBreak =
            Math.abs(
              sRect.top + sRect.height / 2 - (tRect.top + tRect.height / 2),
            ) > 50;

          if (!isLineBreak) {
            // --- Standard Horizontal Flow ---
            const PADDING = 20;
            const midX = (firstSource.x + firstTarget.x) / 2;
            let splitX = midX; // Center Split Point
            let mergeX = midX; // Center Merge Point

            // Adjust Split/Merge X if distances are short
             if (Math.abs(firstTarget.x - firstSource.x) < 40) {
               splitX = (firstSource.x + firstTarget.x) / 2;
               mergeX = splitX;
             }

            // Case 1: Single -> Single
            if (!isCurrParallel && !isNextParallel) {
              const s = currAnchors[0].right;
              const t = nextAnchors[0].left;
              pathData += `M ${s.x} ${s.y} `;

              // Force PERFECT horizontal line if they are close enough (same row)
              if (Math.abs(s.y - t.y) < 15) {
                pathData += `L ${t.x} ${s.y} `; // Snap to source Y
              } else {
                // Use a more predictable S-curve for small vertical offsets
                pathData += `L ${midX} ${s.y} L ${midX} ${t.y} L ${t.x} ${t.y} `;
              }
            }

            // Case 2: Single -> Parallel (Fork)
            else if (!isCurrParallel && isNextParallel) {
              const s = currAnchors[0].right;
              pathData += `M ${s.x} ${s.y} L ${splitX} ${s.y} `; // Main

              const minY = Math.min(...nextAnchors.map((a) => a.left.y));
              const maxY = Math.max(...nextAnchors.map((a) => a.left.y));

              // Ensure vertical line covers the source Y (robustness)
              const vStart = Math.min(minY, s.y);
              const vEnd = Math.max(maxY, s.y);

              pathData += `M ${splitX} ${vStart} L ${splitX} ${vEnd} `; // Vertical Split

              nextAnchors.forEach((target) => {
                pathData += `M ${splitX} ${target.left.y} L ${target.left.x} ${target.left.y} `;
              });
            }

            // Case 3: Parallel -> Single (Merge)
            else if (isCurrParallel && !isNextParallel) {
              const t = nextAnchors[0].left;
              currAnchors.forEach((source) => {
                pathData += `M ${source.right.x} ${source.right.y} L ${mergeX} ${source.right.y} `;
              });
              const minY = Math.min(...currAnchors.map((a) => a.right.y));
              const maxY = Math.max(...currAnchors.map((a) => a.right.y));

              // Ensure vertical line covers the target Y (robustness)
              const vStart = Math.min(minY, t.y);
              const vEnd = Math.max(maxY, t.y);

              pathData += `M ${mergeX} ${vStart} L ${mergeX} ${vEnd} `; // Vertical Merge
              pathData += `M ${mergeX} ${t.y} L ${t.x} ${t.y} `; // Main
            }

            // Case 4: Parallel -> Parallel (Merge -> Bridge -> Split) - THE COMMON BUS PATTERN
            else {
              const mergeX = firstSource.x + 30; // Merge Point
              const splitX = firstTarget.x - 30; // Split Point

              // Calculate Vertical Limits for Source (Merge Spine)
              const srcMinY = Math.min(...currAnchors.map((a) => a.right.y));
              const srcMaxY = Math.max(...currAnchors.map((a) => a.right.y));

              // Calculate Vertical Limits for Target (Split Spine)
              const tgtMinY = Math.min(...nextAnchors.map((a) => a.left.y));
              const tgtMaxY = Math.max(...nextAnchors.map((a) => a.left.y));

              // Determine Bridge Level (Center of logical groups)
              const bridgeY = (srcMinY + srcMaxY + tgtMinY + tgtMaxY) / 4;

              // 1. Merge Phase: Connect all sources to Merge Spine
              currAnchors.forEach((src) => {
                pathData += `M ${src.right.x} ${src.right.y} L ${mergeX} ${src.right.y} `;
              });
              // Draw Merge Spine
              pathData += `M ${mergeX} ${Math.min(srcMinY, bridgeY)} L ${mergeX} ${Math.max(srcMaxY, bridgeY)} `;

              // 2. Common Bridge: Single Line
              pathData += `M ${mergeX} ${bridgeY} L ${splitX} ${bridgeY} `;

              // 3. Split Phase: Draw Split Spine
              pathData += `M ${splitX} ${Math.min(tgtMinY, bridgeY)} L ${splitX} ${Math.max(tgtMaxY, bridgeY)} `;
              // Connect all targets from Split Spine
              nextAnchors.forEach((tgt) => {
                pathData += `M ${splitX} ${tgt.left.y} L ${tgt.left.x} ${tgt.left.y} `;
              });
            }
          } else {
            // --- Wrap / Line Break Logic (Simplified Orthogonal S) ---
            const s = currAnchors[isCurrParallel ? 0 : 0].right;
            const t = nextAnchors[isNextParallel ? 0 : 0].left;

            // Note: Ideally handle merge/split for wraps too, but simplified for minimal overlap risk in standard views
            // Just connect centers of groups
            let sx = s.x;
            let sy = s.y;
            let tx = t.x;
            let ty = t.y;

            // If parallel, adjust start/end points to center of group roughly
            if (isCurrParallel) {
              sx += 20; // Merge offset
              const minY = Math.min(...currAnchors.map((a) => a.right.y));
              const maxY = Math.max(...currAnchors.map((a) => a.right.y));
              sy = (minY + maxY) / 2;

              // Draw merge visual
              currAnchors.forEach(
                (src) =>
                  (pathData += `M ${src.right.x} ${src.right.y} L ${sx} ${src.right.y} `),
              );
              pathData += `M ${sx} ${minY} L ${sx} ${maxY} `;
            }

            if (isNextParallel) {
              const splitX = tx - 20;
              const minY = Math.min(...nextAnchors.map((a) => a.left.y));
              const maxY = Math.max(...nextAnchors.map((a) => a.left.y));
              ty = (minY + maxY) / 2;

              // Draw split visual later
              pathData += `M ${splitX} ${minY} L ${splitX} ${maxY} `;
              nextAnchors.forEach(
                (tgt) =>
                  (pathData += `M ${splitX} ${tgt.left.y} L ${tgt.left.x} ${tgt.left.y} `),
              );
              tx = splitX;
            }

            const farRight = container.scrollWidth - 60; // Increase safety margin
            const farLeft = 60; // Safe Zone

            // Precise Vertical Center Logic using Global Row Bounds
            const sCentY =
              (sRect.top + sRect.height / 2 - contRect.top) / scale;
            const tCentY =
              (tRect.top + tRect.height / 2 - contRect.top) / scale;

            const rowS = rows.find((r) => Math.abs(r.avgCenterY - sCentY) < 30);
            const rowT = rows.find((r) => Math.abs(r.avgCenterY - tCentY) < 30);

            let midY;
            if (rowS && rowT) {
              // Center of the gap between the actual bounding boxes of the two rows
              midY = (rowS.bottom + rowT.top) / 2;
            } else {
              // Fallback
              const rowBottom = Math.max(
                ...currAnchors.map((a) => a.rect.y + a.rect.h),
              );
              const nextRowTop = Math.min(...nextAnchors.map((a) => a.rect.y));
              midY = (rowBottom + nextRowTop) / 2;
            }

            // Safety Clamp: Ensure it never overlaps (e.g. if gap shrinks for some reason)
            // Check against current row bottom
            const rowBottom = Math.max(
              ...currAnchors.map((a) => a.rect.y + a.rect.h),
            );
            if (midY < rowBottom + 10) {
              midY = (rowBottom + nextRowTop) / 2;
            }

            // Radius for corners
            const R = 15;

            // Build Path with Rounded Corners (Arc)
            // 1. Move to Start
            pathData += `M ${sx} ${sy} `;

            // 2. Line to Far Right (minus radius)
            pathData += `L ${farRight - R} ${sy} `;
            // Curve Down
            pathData += `Q ${farRight} ${sy} ${farRight} ${sy + R} `;

            // 3. Line Down to MidY (minus radius)
            pathData += `L ${farRight} ${midY - R} `;
            // Curve Left
            pathData += `Q ${farRight} ${midY} ${farRight - R} ${midY} `;

            // 4. Line Left to Far Left (plus radius)
            pathData += `L ${farLeft + R} ${midY} `;
            // Curve Down
            pathData += `Q ${farLeft} ${midY} ${farLeft} ${midY + R} `;

            // 5. Line Down to Target Y (minus radius)
            pathData += `L ${farLeft} ${ty - R} `;
            // Curve Right
            pathData += `Q ${farLeft} ${ty} ${farLeft + R} ${ty} `;

            // 6. Line to Target
            pathData += `L ${tx} ${ty} `;
          }
        }

        const path = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "path",
        );
        path.setAttribute("d", pathData);
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "#94a3b8");
        path.setAttribute("stroke-width", "2");
        path.setAttribute("stroke-linejoin", "round");
        path.setAttribute("marker-end", "url(#arrowhead)");
        svg.appendChild(path);
      }

      // 3. Main Generation (Flexbox + Cards)
      async function generateRBDAuto(viewNodeId = null, focusNodeId = null) {
        const canvas = document.getElementById("rbdCanvas");
        // Force Grid Centering on Parent
        if (canvas) {
            canvas.className = "flex-1 overflow-auto custom-scrollbar grid place-items-center p-10 transition-all duration-500 relative";
        }
        const headerInfo = document.getElementById("rbdHeaderInfo");
        const controls = document.getElementById("rbdControls");

        // Data Check
        if (
          !systemTree ||
          !systemTree.children ||
          systemTree.children.length === 0
        ) {
          if (canvas)
            canvas.innerHTML =
              '<div class="p-10 text-slate-400">데이터가 없습니다.</div>';
          return;
        }

        // Find Logic
        let targetNode = systemTree;
        if (viewNodeId) {
          const findNode = (node, id) => {
            if (node.id === id) return node;
            if (node.children) {
              for (let c of node.children) {
                const f = findNode(c, id);
                if (f) return f;
              }
            }
            return null;
          };
          targetNode = findNode(systemTree, viewNodeId) || systemTree;
        }

        // Calculate Metrics
        const lambda = targetNode.lambda || 0;
        const mtbf = lambda > 0 ? (1 / lambda).toFixed(0) : "∞";

        // UI Updates (Header/Controls)
        if (headerInfo) {
          headerInfo.innerHTML = ``;
          headerInfo.classList.remove("opacity-0");
        }
        if (controls) {
          controls.innerHTML = `

                    <div class="inline-flex items-center gap-1 ml-2 bg-slate-100 p-1 rounded">

                        <span id="zoomLevelText" class="text-xs w-8 text-center">${Math.round(rbdZoomLevel * 100)}%</span>
                        <button onclick="zoomIn()" class="w-6 h-6 bg-white rounded border">+</button>
                    </div>
                    <button id="rbdFullscreenBtn" onclick="toggleRBDFullscreen()" class="bg-slate-800 hover:bg-slate-900 text-white px-3 py-1 rounded text-xs font-bold transition-all ml-2">
                        📺 전체화면
                    </button>
                `;

          // Update fullscreen button text based on current state
          setTimeout(() => {
            if (window.updateRBDFullscreenButton) {
              window.updateRBDFullscreenButton();
            }
          }, 0);
        }

        // Generate HTML (Flexbox Grid)
        // CRITICAL FIX: If viewing a leaf node or a node with no children, 
        // we should render the node itself as a card.
        const children =
          targetNode.children && targetNode.children.length > 0
            ? [...targetNode.children].sort((a, b) => compareIds(a.id, b.id))
            : [targetNode];

        const MARGIN = 100;

        let html = `
                <div id="rbdContainer" class="relative bg-white" style="padding: 100px; display: block; width: auto; box-sizing: border-box; overflow: visible;">
                    <svg id="rbdConnectors" class="absolute top-0 left-0 w-full h-full pointer-events-none" style="z-index: 1; overflow: visible;"></svg>
                    <div id="rbdNodes" class="relative flex flex-wrap items-center justify-center content-center" style="gap: 120px; z-index: 2;">
                        <div class="rbd-node flex-shrink-0 flex flex-col justify-center" data-id="START" style="align-self: center; margin-top: auto !important; margin-bottom: auto !important;"><div class="w-16 h-16 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold shadow-lg">START</div></div>
            `;

        children.forEach((child) => {
          const isRedundant = child.redundancy;
          // Use the standardized Item property from processRAM
          const itemName = child.Item || "Item " + child.id;
          const cleanItemName = String(itemName).trim();
          const displayItem = cleanItemName.substring(0, 30) + (cleanItemName.length > 30 ? "..." : "");
          const cleanTitle = cleanItemName.replace(/"/g, "'");
          
          if (!cleanItemName && child.id !== "START" && child.id !== "END") {
            console.warn("Item name missing for node:", child.id, child);
          }
          const hasChildren = child.children && child.children.length > 0;

          // Add 'rbd-card' class for connector targeting
          const baseLambda = child.baseLambda || 0;
          const totalLambda = child.lambda || 0;
          const mtbf = totalLambda > 0 ? (1 / totalLambda).toFixed(0) : "∞";
          const mtbfDisplay =
            mtbf === "∞" ? "∞" : parseInt(mtbf).toLocaleString();
          
          const isError = child.calcError === true;
          const cardBg = isError ? "bg-red-50 border-red-300" : "bg-white border-slate-300";
          const textColor = isError ? "text-red-600" : "text-blue-600";
          const displayMTBFValue = isError ? "계산불가" : (mtbfDisplay + "h");
          const displayFRValue = isError ? "-" : totalLambda.toExponential(4);

          const onclickAction = hasChildren
            ? `onclick="generateRBDAuto('${child.id}')"`
            : "";
          const cursorClass = hasChildren
            ? "cursor-pointer hover:scale-105"
            : "cursor-default";
          const clickHint = hasChildren
            ? `<div class="text-[10px] text-blue-500 mt-2 font-bold">🔍 Click to Expand</div>`
            : "";

          // Unified Style: White background, slate border for ALL nodes
          const redN = child.redN || (child.redundancyStr && child.redundancyStr.match(/\d+oo(\d+)/) ? parseInt(child.redundancyStr.match(/\d+oo(\d+)/)[1]) : (isRedundant ? child.qty : 1));
          const unitQty = child.qty / (redN || 1);

          const getCardHtml = (idx = null) => {
            const suffix = idx !== null ? ` #${idx}` : "";
            const itemDisplayName = displayItem ? (displayItem + suffix) : "";
            const itemFullTitle = cleanTitle ? (cleanTitle + suffix) : "";

            const displayQty = isError ? "N/A" : (isRedundant ? unitQty : child.qty);
            const displayFR = isError ? "N/A" : baseLambda.toExponential(4);
            const unitMTBFVal = baseLambda > 0 ? (1 / baseLambda).toFixed(0) : "∞";
            const displayUnitMTBF = isError ? "N/A" : (unitMTBFVal === "∞" ? "∞" : parseInt(unitMTBFVal).toLocaleString() + "h");

            return `
                    <div class="rbd-card ${cardBg} border-2 rounded-xl p-3 shadow-md w-[240px] min-h-[140px] flex flex-col justify-between transition-transform relative group ${cursorClass}"
                         ${onclickAction} title="${isError ? (child.calcErrorMsg || 'Calculation Error') : ''}">
                        <div class="mb-3">
                            <div class="flex items-center gap-2 mb-1">
                                <span class="text-[10px] font-bold text-slate-400">ID: ${child.id}</span>
                                ${isError ? '<span class="text-[10px] font-bold text-red-500 ml-auto">⚠️ ERROR</span>' : ''}
                            </div>
                            <div class="font-bold text-slate-800 text-sm break-words leading-snug" title="${itemFullTitle.replace(/'/g, "&#39;")}">
                                ${itemDisplayName || `<span class="text-slate-400 italic">No Name</span>`}
                            </div>
                        </div>
                        
                        <!-- Metrics List -->
                        <div class="flex flex-col gap-1 text-xs ${isError ? 'bg-red-100/50' : 'bg-slate-100'} p-2 rounded border ${isError ? 'border-red-100' : 'border-slate-200'} mb-2">
                            <div class="flex justify-between items-center">
                                <span class="text-slate-900 font-bold">Qty</span>
                                <span class="font-mono ${textColor} text-sm font-bold">${displayQty}</span>
                            </div>
                            <div class="flex justify-between items-center">
                                <span class="text-slate-900 font-bold">Unit FR</span>
                                <span class="font-mono ${textColor} text-sm font-bold">${displayFR}</span>
                            </div>
                            <div class="flex justify-between items-center">
                                <span class="text-slate-900 font-bold">Unit MTBF</span>
                                <span class="font-mono ${textColor} text-sm font-bold">${displayUnitMTBF}</span>
                            </div>
                            ${idx === null ? `
                            <div class="flex justify-between items-center border-t border-slate-200 mt-1 pt-1">
                                <span class="text-slate-900 font-bold">Total FR</span>
                                <span class="font-mono ${textColor} text-sm font-bold">${displayFRValue}</span>
                            </div>
                            <div class="flex justify-between items-center">
                                <span class="text-slate-900 font-bold">Total MTBF</span>
                                <span class="font-mono ${textColor} text-sm font-bold">${displayMTBFValue}</span>
                            </div>
                            ` : ''}
                        </div>
                        ${clickHint}
                    </div>
                `;
          };

          // Result Label (Output) - System calculated value
          const errorMsgEscapedAttr = (child.calcErrorMsg || "").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
          const alertMsgEscaped = (child.calcErrorMsg || "").replace(/'/g, "\\'").replace(/"/g, "&quot;");

          if (isRedundant) {
            // Unified Container: No dashed border, stack up to 5 units visually
            let cardsHtml = "";
            const visualCount = Math.min(child.qty, 5);
            for (let i = 1; i <= visualCount; i++) {
              cardsHtml += getCardHtml(i);
            }
            html += `<div class="rbd-node flex-shrink-0 flex flex-col justify-center" data-id="${child.id}" style="align-self: center; margin-top: auto !important; margin-bottom: auto !important;"><div class="flex flex-col gap-6 p-2">${cardsHtml}</div></div>`;
            
            // Voting Gate (k/n) display
            const k = child.reqQty || 1;
            const n = child.qty || 1;
            if (n > 1) {
                html += `
                <div class="rbd-node flex-shrink-0 flex flex-col items-center justify-center relative" data-type="VOTE" style="z-index: 20; align-self: center; margin-top: auto !important; margin-bottom: auto !important;">
                    <div class="w-14 h-14 rounded-full border-4 border-slate-400 bg-white flex items-center justify-center font-black text-slate-800 text-sm shadow-md relative">
                        ${k}oo${n}
                    </div>
                    <div class="absolute top-full mt-2 left-1/2 transform -translate-x-1/2 px-3 py-2 ${isError ? 'bg-red-50 border-red-300' : 'bg-slate-100 border-slate-200'} border-2 text-xs font-bold rounded-lg shadow-md z-30 whitespace-nowrap cursor-pointer flex flex-col items-start gap-1"
                         title="${isError ? errorMsgEscapedAttr : ''}"
                         ${isError ? `onclick="alert('${alertMsgEscaped}')"` : ''}>
                         <div class="flex justify-between w-full gap-4"><span class="text-slate-900">FR</span> <span class="font-mono ${textColor}">${displayFRValue}</span></div>
                         <div class="flex justify-between w-full gap-4"><span class="text-slate-900">MTBF</span> <span class="font-mono ${textColor}">${displayMTBFValue}</span></div>
                    </div>
                </div>
                `;
            }
          } else {
            html += `<div class="rbd-node flex-shrink-0 flex flex-col justify-center" data-id="${child.id}" style="align-self: center; margin-top: auto !important; margin-bottom: auto !important;"><div class="flex flex-col gap-6 p-2">${getCardHtml()}</div></div>`;
          }
        });

        html += `<div class="rbd-node flex-shrink-0" data-id="END" style="align-self: center; margin-top: auto !important; margin-bottom: auto !important;"><div class="w-16 h-16 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold shadow-lg">END</div></div>`;
        
        // System Result Metrics Block (Next to END)
        html += `
            <div class="flex items-center" style="align-self: center; margin-left: -120px;">
                <div class="text-black mx-2">➤</div>
                <div class="bg-white border-2 border-slate-300 rounded-xl p-4 shadow-md flex flex-col gap-2 min-w-[200px]">
                    <div class="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2 mb-1">Result</div>
                    <div class="flex flex-col gap-1 bg-slate-100 p-2 rounded border border-slate-200">
                        <div class="flex justify-between items-center text-xs">
                            <span class="text-slate-900 font-bold">Total FR</span>
                            <span class="font-mono text-blue-600 font-bold">${lambda.toExponential(4)}</span>
                        </div>
                        <div class="flex justify-between items-center text-xs">
                            <span class="text-slate-900 font-bold">Total MTBF</span>
                            <span class="font-mono text-blue-600 font-bold">${mtbf === "∞" ? "∞" : parseInt(mtbf).toLocaleString()}h</span>
                        </div>
                    </div>
                </div>
            </div>
        `;

        html += `</div></div>`;

        canvas.innerHTML = html;
        window.updateRBDZoom();

        // --- Focus Scroll Position ---
        // Use requestAnimationFrame to ensure rendering is complete
        requestAnimationFrame(() => {
            if (canvas) {
                const targetId = focusNodeId;
                
                if (targetId) {
                    const targetNodeEl = canvas.querySelector(`.rbd-node[data-id="${targetId}"]`);
                    if (targetNodeEl) {
                        console.log(`Scrolling to Node ${targetId}`);
                        targetNodeEl.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'center' });
                        return; 
                    } else {
                        console.warn(`Node ${targetId} not found in RBD view.`);
                    }
                }
                
                // Fallback: Center whole diagram if no target or target not found
                canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
                canvas.scrollTop = (canvas.scrollHeight - canvas.clientHeight) / 2;
            }
        });

        // --- Reactive Connector Logic ---
        const container = document.getElementById("rbdContainer");

        // 1. Initial Draw
        requestAnimationFrame(drawConnectors);

        // 2. Setup ResizeObserver for Fluid Reflow
        if (window.rbdResizeObserver) {
          window.rbdResizeObserver.disconnect();
        }

        let resizeTimeout;
        window.rbdResizeObserver = new ResizeObserver((entries) => {
          // Debounce
          cancelAnimationFrame(resizeTimeout);
          resizeTimeout = requestAnimationFrame(() => {
            drawConnectors();
          });
        });

        window.rbdResizeObserver.observe(container);

        // Also maintain window resize listener for zoom events or layout shifts outside container
        window.removeEventListener("resize", drawConnectors);
        window.addEventListener("resize", () => {
          cancelAnimationFrame(resizeTimeout);
          resizeTimeout = requestAnimationFrame(drawConnectors);
        });
      }

      function compareIds(a, b) {
        const pa = a.split(".").map(Number);
        const pb = b.split(".").map(Number);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
          if ((pa[i] || 0) < (pb[i] || 0)) return -1;
          if ((pa[i] || 0) > (pb[i] || 0)) return 1;
        }
        return 0;
      }

      // 전체화면 토글 함수
      function toggleRAMFullscreen() {
        console.log("toggleRAMFullscreen called");
        const ramCard = document.getElementById("ramCard");
        const ramBtn = document.getElementById("ramFullscreenBtn");
        const isFullscreen = ramCard.classList.contains("fullscreen");
        console.log("Current fullscreen state:", isFullscreen);

        if (isFullscreen) {
          console.log("Removing fullscreen...");
          ramCard.classList.remove("fullscreen");
          ramCard.style.height = "calc(50vh - 80px)";
          ramCard.style.position = "";
          ramCard.style.top = "";
          ramCard.style.left = "";
          ramCard.style.width = "";
          ramCard.style.zIndex = "";
          ramBtn.innerHTML = "📺 전체화면";
        } else {
          console.log("Adding fullscreen...");
          ramCard.classList.add("fullscreen");
          ramCard.style.height = "100vh";
          ramCard.style.position = "fixed";
          ramCard.style.top = "0";
          ramCard.style.left = "0";
          ramCard.style.width = "100vw";
          ramCard.style.zIndex = "9999";
          ramBtn.innerHTML = "🔙 초기화면";
        }
        console.log(
          "New fullscreen state:",
          ramCard.classList.contains("fullscreen"),
        );
      }

      // ESC 키로 전체화면 해제
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" || e.keyCode === 27) {
          console.log("ESC key pressed");
          const ramCard = document.getElementById("ramCard");

          // RAM Analysis 전체화면 해제
          if (ramCard) {
            const isFullscreen = ramCard.classList.contains("fullscreen");
            console.log("RAM Card fullscreen:", isFullscreen);

            if (isFullscreen) {
              console.log("Exiting fullscreen...");
              toggleRAMFullscreen();
            }
          }
        }
      });
    