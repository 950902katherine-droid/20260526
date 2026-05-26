let rainData = null;
let cwaMetaData = null;
let combinedData = [];
let myMap;
let canvas;
let sidebarWidth = 220; // 左側面板寬度
let listHoveredStation = null; // 紀錄從清單中懸停的站點

// 台北市主要測站經緯度座標對照表 (用於精確定位)
const stationCoords = {
  "湖田國小": { lat: 25.1528, lon: 121.5323 },
  "大屯國小": { lat: 25.1741, lon: 121.4925 },
  "桃源國中": { lat: 25.1397, lon: 121.4914 },
  "北投國小": { lat: 25.1321, lon: 121.5005 },
  "陽明高中": { lat: 25.0945, lon: 121.5148 },
  "太平國小": { lat: 25.0610, lon: 121.5111 },
  "民生國中": { lat: 25.0602, lon: 121.5606 },
  "中正國中": { lat: 25.0336, lon: 121.5201 },
  "三興國小": { lat: 25.0303, lon: 121.5583 },
  "格致國中": { lat: 25.1362, lon: 121.5387 },
  "平等國小": { lat: 25.1278, lon: 121.5714 },
  "至善國中": { lat: 25.1014, lon: 121.5489 },
  "碧湖國小": { lat: 25.0811, lon: 121.5878 },
  "東湖國小": { lat: 25.0689, lon: 121.6169 },
  "瑠公國中": { lat: 25.0372, lon: 121.5847 },
  "舊莊國小": { lat: 25.0402, lon: 121.6186 },
  "博嘉國小": { lat: 25.0000, lon: 121.5886 },
  "北政國中": { lat: 24.9861, lon: 121.5786 },
  "長安國小": { lat: 25.0489, lon: 121.5283 },
  "萬華國中": { lat: 25.0278, lon: 121.4986 },
  "台灣大學(新)": { lat: 25.0175, lon: 121.5397 },
  "雙園": { lat: 25.0232, lon: 121.4925 },
  "中洲": { lat: 25.1235, lon: 121.4608 }
};

// 地圖初始設定：以台北市中心為準
const options = {
  lat: 25.0478,
  lng: 121.5319,
  zoom: 12,
  style: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
};

function setup() {
  // 建立全螢幕畫布
  canvas = createCanvas(windowWidth, windowHeight);

  // 初始化 Mappa 實例，並將地圖疊加在畫布下方
  const mappa = new Mappa('Leaflet');
  myMap = mappa.tileMap(options);
  myMap.overlay(canvas);
  
  // 使用不同的代理伺服器嘗試解決 CORS 與 413 問題
  const rainProxy = 'https://corsproxy.io/?'; // 適用於雨量資料
  const metaProxy = 'https://api.allorigins.win/raw?url='; // 適用於較大的測站描述檔

  // 台北市雨量 API 網址
  const apiUrl = 'https://wic.gov.taipei/OpenData/API/Rain/Get?stationNo=&loginId=open_rain&dataKey=85452C1D';
  
  // 中央氣象署測站資料 API (用於取得經緯度)
  // 注意：此處的 Authorization Key 必須是有效的，否則會導致連線失敗
  const cwaUrl = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/O-A0002-001?Authorization=rdec-key-123-45678-011121314';
  
  // 同時取得兩份資料
  loadJSON(metaProxy + encodeURIComponent(cwaUrl), (meta) => {
    console.log("CWA 資料載入成功");
    if (meta && meta.records && meta.records.Station) {
      cwaMetaData = meta.records.Station;
    }
    checkAndCombineData();
  }, (err) => {
    console.warn("CWA API 載入失敗或超時，程式將優先使用 stationCoords 對照表");
    checkAndCombineData();
  });

  loadJSON(rainProxy + encodeURIComponent(apiUrl), (rain) => {
    console.log("台北市雨量資料載入成功");
    // 有些代理伺服器會把陣列包在 contents 或 data 屬性裡
    if (Array.isArray(rain)) {
      rainData = rain;
    } else if (rain.contents && Array.isArray(rain.contents)) {
      rainData = rain.contents;
    } else if (rain.data && Array.isArray(rain.data)) {
      rainData = rain.data;
    } else {
      console.error("無法辨識的台北市雨量資料格式", rain);
    }
    checkAndCombineData();
  }, (err) => {
    console.error("台北市雨量 API 載入失敗:", err);
    checkAndCombineData();
  });

  // 初始化時先跑一次，確保在 API 回傳前地圖上就有站點
  checkAndCombineData();
}

function draw() {
  // 清除畫布背景，讓底層的地圖能夠透出來
  clear();
  
  let hoveredStation = null;
  let totalRain = 0;

  if (combinedData.length === 0) {
    textAlign(CENTER, CENTER);
    textSize(20);
    fill(100);
    text("正在連線至 API...", width / 2 + sidebarWidth/2, height / 2);
    return;
  }

  // --- 1. 繪製地圖上的圓標 ---
  for (let station of combinedData) {
    let pos = myMap.latLngToPixel(station.lat, station.lon);
    let rainVal = parseFloat(station.now) || 0;
    totalRain += rainVal;

    // 判斷圓圈大小：如果滑鼠在地圖圓點上，或滑鼠在左側清單對應站名上，則加大
    let isSelected = (listHoveredStation && listHoveredStation.name === station.name);
    let d = dist(mouseX, mouseY, pos.x, pos.y);
    let currentRadius = isSelected || d < 10 ? 25 : 12;

    if (d < currentRadius / 2) {
      hoveredStation = station;
    }

    // 顏色區分：大於 10mm 紅色，其餘白色
    if (rainVal > 10) {
      fill(255, 0, 0, 200); // 紅色
      stroke(255);
    } else {
      fill(255, 255, 255, 200); // 白色
      stroke(100);
    }
    
    strokeWeight(1);
    ellipse(pos.x, pos.y, currentRadius, currentRadius);
  }

  // --- 2. 繪製左側資訊面板 ---
  drawSidebar();

  // --- 3. 繪製右上角天氣特效 ---
  let avgRain = totalRain / combinedData.length;
  drawWeatherEffect(avgRain);

  // --- 4. 繪製懸停資料視窗 (Tooltip) ---
  if (hoveredStation) {
    drawTooltip(mouseX, mouseY, hoveredStation);
  }
}

// 雨量顏色分級邏輯 (提供 6 種分類)
function getRainColor(val) {
  if (val === "無資料" || isNaN(parseFloat(val))) return [150, 150, 150, 200]; // 灰色
  let v = parseFloat(val);
  
  if (v <= 0)   return [0, 191, 255, 200];   // 天空藍 (0 mm)
  if (v <= 0.5) return [255, 215, 0, 200];   // 太陽黃 (微量: 0.1~0.5)
  if (v <= 2)   return [50, 205, 50, 200];   // 酸橙綠 (小雨: 0.6~2.0)
  if (v <= 10)  return [255, 255, 0, 200];   // 純黃色 (中雨: 2.1~10)
  if (v <= 30)  return [255, 140, 0, 200];   // 深橘色 (大雨: 10.1~30)
  return [255, 0, 0, 200];                   // 紅色 (豪雨: > 30)
}

// 繪製側邊面板
function drawSidebar() {
  push();
  // 背景
  fill(0, 0, 0, 150);
  noStroke();
  rect(0, 0, sidebarWidth, height);

  // 標題
  fill(255);
  textSize(16);
  textAlign(LEFT, TOP);
  text("測站雨量清單", 15, 20);
  stroke(255, 100);
  line(15, 45, sidebarWidth - 15, 45);

  // 測站列表
  let startY = 60;
  let lineHeight = 28;
  listHoveredStation = null; // 重置

  combinedData.forEach((station, i) => {
    let y = startY + i * lineHeight;
    
    // 檢查滑鼠是否懸停在清單項目上
    if (mouseX > 0 && mouseX < sidebarWidth && mouseY > y && mouseY < y + lineHeight) {
      fill(255, 255, 0, 100);
      rect(0, y, sidebarWidth, lineHeight);
      listHoveredStation = station; // 紀錄被清單選中的站
    }

    // 清單文字顏色同步級別
    let c = getRainColor(station.now);
    fill(c[0], c[1], c[2]); 
    textSize(14);
    noStroke();
    text(`${station.name}:`, 15, y + 5);
    textAlign(RIGHT);
    let displayNow = station.now === "無資料" ? "無" : station.now;
    text(`${displayNow} mm`, sidebarWidth - 15, y + 5);
    textAlign(LEFT);
  });

  // --- 5. 顏色圖例 ---
  let legendY = height - 190;
  let labels = [
    { txt: "無降雨 (0)", col: [0, 191, 255] },
    { txt: "微量 (0.1-0.5)", col: [255, 215, 0] },
    { txt: "小雨 (0.6-2)", col: [50, 205, 50] },
    { txt: "中雨 (2.1-10)", col: [255, 255, 0] },
    { txt: "大雨 (10.1-30)", col: [255, 140, 0] },
    { txt: "豪雨 (> 30)", col: [255, 0, 0] }
  ];

  fill(255);
  text("雨量圖例 (mm):", 15, legendY);

  labels.forEach((item, i) => {
    fill(item.col);
    ellipse(25, legendY + 25 + i * 22, 12, 12);
    fill(255);
    text(item.txt, 40, legendY + 20 + i * 22);
  });
  pop();
}

// 右上角天氣特效
function drawWeatherEffect(avgRain) {
  push();
  translate(width - 80, 80);
  if (avgRain > 0.5) {
    // 下雨效果 (藍色線條)
    stroke(100, 150, 255);
    strokeWeight(3);
    for(let i=0; i<5; i++) {
      let xOff = sin(frameCount * 0.1 + i) * 10;
      line(-20 + i*10 + xOff, -20 + (frameCount % 20), -15 + i*10 + xOff, 0 + (frameCount % 20));
    }
  } else {
    // 大太陽效果
    noStroke();
    fill(255, 200, 0);
    ellipse(0, 0, 60, 60);
    // 光芒
    stroke(255, 200, 0);
    strokeWeight(4);
    for (let a = 0; a < TWO_PI; a += PI / 4) {
      line(sin(a) * 40, cos(a) * 40, sin(a) * 55, cos(a) * 55);
    }
  }
  pop();
}


// 整合兩份資料的邏輯
function checkAndCombineData() {
  combinedData = [];
  
  // 決定資料來源：如果有 API 資料就用 API，否則用手動座標表當作基礎
  let source = [];
  if (rainData && Array.isArray(rainData)) {
    source = rainData;
  } else {
    // 如果 API 失敗，建立一個包含所有已知測站但雨量為 "無資料" 的列表
    source = Object.keys(stationCoords).map(name => ({
      stationName: name,
      now: "無資料"
    }));
  }

  if (source.length > 0) {
    for (let r of source) {
      let lat = null;
      let lon = null;
      // 1. 優先使用手動建立的座標對照表 (確保最準確且不因 API 失敗而消失)
      if (stationCoords[r.stationName]) {
        lat = stationCoords[r.stationName].lat;
        lon = stationCoords[r.stationName].lon;
      } 
      // 2. 如果對照表沒有，嘗試使用 CWA API 抓取的座標
      else if (cwaMetaData) {
        let meta = cwaMetaData.find(m => m.StationName === r.stationName);
        if (meta && meta.GeoCoordinate && meta.GeoCoordinate.Coordinate) {
          lat = Number(meta.GeoCoordinate.Coordinate[1].StationLatitude);
          lon = Number(meta.GeoCoordinate.Coordinate[0].StationLongitude);
        }
      }
      // 3. 最後使用台北市 API 內建的座標作為備援
      if (lat === null || lon === null) {
        lat = Number(r.lat);
        lon = Number(r.lon);
      }

      // 只要有有效座標就加入顯示清單
      if (!isNaN(lat) && !isNaN(lon) && lat !== 0) {
        combinedData.push({
          name: r.stationName,
          now: r.now,
          lat: lat,
          lon: lon
        });
      }
    }
  }
}

// 繪製懸停資料顯示框
function drawTooltip(x, y, station) {
  let txt = `測站: ${station.name}\n雨量: ${station.now} mm`;
  textSize(14);
  let boxW = textWidth(station.name) + 60;
  let boxH = 50;

  push();
  translate(x + 10, y - boxH - 10);
  fill(0, 180);
  noStroke();
  rect(0, 0, boxW, boxH, 5);
  
  fill(255);
  textAlign(LEFT, TOP);
  text(txt, 10, 10);
  pop();
}

// 當視窗大小改變時，自動調整畫布大小
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
