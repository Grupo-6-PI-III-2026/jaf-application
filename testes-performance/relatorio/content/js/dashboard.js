/*
   Licensed to the Apache Software Foundation (ASF) under one or more
   contributor license agreements.  See the NOTICE file distributed with
   this work for additional information regarding copyright ownership.
   The ASF licenses this file to You under the Apache License, Version 2.0
   (the "License"); you may not use this file except in compliance with
   the License.  You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
var showControllersOnly = false;
var seriesFilter = "";
var filtersOnlySampleSeries = true;

/*
 * Add header in statistics table to group metrics by category
 * format
 *
 */
function summaryTableHeader(header) {
    var newRow = header.insertRow(-1);
    newRow.className = "tablesorter-no-sort";
    var cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Requests";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 3;
    cell.innerHTML = "Executions";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 7;
    cell.innerHTML = "Response Times (ms)";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Throughput";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 2;
    cell.innerHTML = "Network (KB/sec)";
    newRow.appendChild(cell);
}

/*
 * Populates the table identified by id parameter with the specified data and
 * format
 *
 */
function createTable(table, info, formatter, defaultSorts, seriesIndex, headerCreator) {
    var tableRef = table[0];

    // Create header and populate it with data.titles array
    var header = tableRef.createTHead();

    // Call callback is available
    if(headerCreator) {
        headerCreator(header);
    }

    var newRow = header.insertRow(-1);
    for (var index = 0; index < info.titles.length; index++) {
        var cell = document.createElement('th');
        cell.innerHTML = info.titles[index];
        newRow.appendChild(cell);
    }

    var tBody;

    // Create overall body if defined
    if(info.overall){
        tBody = document.createElement('tbody');
        tBody.className = "tablesorter-no-sort";
        tableRef.appendChild(tBody);
        var newRow = tBody.insertRow(-1);
        var data = info.overall.data;
        for(var index=0;index < data.length; index++){
            var cell = newRow.insertCell(-1);
            cell.innerHTML = formatter ? formatter(index, data[index]): data[index];
        }
    }

    // Create regular body
    tBody = document.createElement('tbody');
    tableRef.appendChild(tBody);

    var regexp;
    if(seriesFilter) {
        regexp = new RegExp(seriesFilter, 'i');
    }
    // Populate body with data.items array
    for(var index=0; index < info.items.length; index++){
        var item = info.items[index];
        if((!regexp || filtersOnlySampleSeries && !info.supportsControllersDiscrimination || regexp.test(item.data[seriesIndex]))
                &&
                (!showControllersOnly || !info.supportsControllersDiscrimination || item.isController)){
            if(item.data.length > 0) {
                var newRow = tBody.insertRow(-1);
                for(var col=0; col < item.data.length; col++){
                    var cell = newRow.insertCell(-1);
                    cell.innerHTML = formatter ? formatter(col, item.data[col]) : item.data[col];
                }
            }
        }
    }

    // Add support of columns sort
    table.tablesorter({sortList : defaultSorts});
}

$(document).ready(function() {

    // Customize table sorter default options
    $.extend( $.tablesorter.defaults, {
        theme: 'blue',
        cssInfoBlock: "tablesorter-no-sort",
        widthFixed: true,
        widgets: ['zebra']
    });

    var data = {"OkPercent": 94.0828402366864, "KoPercent": 5.9171597633136095};
    var dataset = [
        {
            "label" : "FAIL",
            "data" : data.KoPercent,
            "color" : "#FF6347"
        },
        {
            "label" : "PASS",
            "data" : data.OkPercent,
            "color" : "#9ACD32"
        }];
    $.plot($("#flot-requests-summary"), dataset, {
        series : {
            pie : {
                show : true,
                radius : 1,
                label : {
                    show : true,
                    radius : 3 / 4,
                    formatter : function(label, series) {
                        return '<div style="font-size:8pt;text-align:center;padding:2px;color:white;">'
                            + label
                            + '<br/>'
                            + Math.round10(series.percent, -2)
                            + '%</div>';
                    },
                    background : {
                        opacity : 0.5,
                        color : '#000'
                    }
                }
            }
        },
        legend : {
            show : true
        }
    });

    // Creates APDEX table
    createTable($("#apdexTable"), {"supportsControllersDiscrimination": true, "overall": {"data": [0.9401627218934911, 500, 1500, "Total"], "isController": false}, "titles": ["Apdex", "T (Toleration threshold)", "F (Frustration threshold)", "Label"], "items": [{"data": [0.0, 500, 1500, "G3 - Listar obras "], "isController": false}, {"data": [0.99, 500, 1500, "G3 - Página inicial "], "isController": false}, {"data": [0.995, 500, 1500, "G1 - Página inicial -1"], "isController": false}, {"data": [1.0, 500, 1500, "G1 - Página inicial -2"], "isController": false}, {"data": [0.995, 500, 1500, "G1 - Página inicial -3"], "isController": false}, {"data": [1.0, 500, 1500, "G1 - Página inicial -4"], "isController": false}, {"data": [1.0, 500, 1500, "G2 - Página inicial "], "isController": false}, {"data": [1.0, 500, 1500, "G1 - Listar obras "], "isController": false}, {"data": [1.0, 500, 1500, "G3 - Página inicial -3"], "isController": false}, {"data": [1.0, 500, 1500, "G1 - Login"], "isController": false}, {"data": [1.0, 500, 1500, "G3 - Página inicial -4"], "isController": false}, {"data": [1.0, 500, 1500, "G3 - Página inicial -1"], "isController": false}, {"data": [1.0, 500, 1500, "G3 - Página inicial -2"], "isController": false}, {"data": [1.0, 500, 1500, "G2 - Listar obras "], "isController": false}, {"data": [1.0, 500, 1500, "G3 - Página inicial -0"], "isController": false}, {"data": [1.0, 500, 1500, "G2 - Página inicial -4"], "isController": false}, {"data": [1.0, 500, 1500, "G2 - Login"], "isController": false}, {"data": [0.99, 500, 1500, "G1 - Página inicial "], "isController": false}, {"data": [1.0, 500, 1500, "G1 - Página inicial -0"], "isController": false}, {"data": [1.0, 500, 1500, "G2 - Página inicial -1"], "isController": false}, {"data": [1.0, 500, 1500, "G2 - Página inicial -0"], "isController": false}, {"data": [1.0, 500, 1500, "G2 - Página inicial -3"], "isController": false}, {"data": [0.0, 500, 1500, "G3 - Login"], "isController": false}, {"data": [1.0, 500, 1500, "G2 - Página inicial -2"], "isController": false}]}, function(index, item){
        switch(index){
            case 0:
                item = item.toFixed(3);
                break;
            case 1:
            case 2:
                item = formatDuration(item);
                break;
        }
        return item;
    }, [[0, 0]], 3);

    // Create statistics table
    createTable($("#statisticsTable"), {"supportsControllersDiscrimination": true, "overall": {"data": ["Total", 6760, 400, 5.9171597633136095, 79.43121301775162, 1, 1285, 56.0, 253.0, 298.59999999999854, 413.0, 156.641023264436, 16580.774951991032, 89.69956017123923], "isController": false}, "titles": ["Label", "#Samples", "FAIL", "Error %", "Average", "Min", "Max", "Median", "90th pct", "95th pct", "99th pct", "Transactions/s", "Received", "Sent"], "items": [{"data": ["G3 - Listar obras ", 300, 300, 100.0, 5.860000000000006, 3, 25, 6.0, 8.0, 8.0, 10.990000000000009, 49.04364884747425, 33.81329695929377, 7.232022437469348], "isController": false}, {"data": ["G3 - Página inicial ", 300, 0, 0.0, 312.6433333333334, 227, 766, 264.0, 417.90000000000003, 435.79999999999995, 651.7800000000002, 45.64820450395618, 25151.493195564515, 55.09880934266585], "isController": false}, {"data": ["G1 - Página inicial -1", 100, 0, 0.0, 48.75000000000003, 1, 611, 30.0, 166.00000000000063, 190.74999999999994, 607.3599999999981, 9.819324430479183, 54.65844477243716, 4.339105766398272], "isController": false}, {"data": ["G1 - Página inicial -2", 100, 0, 0.0, 36.120000000000005, 4, 66, 51.5, 62.0, 65.0, 66.0, 9.765625, 2210.9317779541016, 4.3773651123046875], "isController": false}, {"data": ["G1 - Página inicial -3", 100, 0, 0.0, 174.21000000000004, 55, 1155, 151.5, 346.2000000000005, 372.84999999999997, 1147.6699999999962, 9.68804495252858, 440.3520128427146, 7.705969349447782], "isController": false}, {"data": ["G1 - Página inicial -4", 50, 0, 0.0, 60.4, 55, 71, 59.0, 67.0, 69.44999999999999, 71.0, 5.413012882970662, 5.381296010609505, 0.8986447168994263], "isController": false}, {"data": ["G2 - Página inicial ", 250, 0, 0.0, 283.41599999999994, 231, 443, 258.0, 400.9, 414.45, 440.98, 9.583684735106955, 5280.500301287089, 34.02956806332899], "isController": false}, {"data": ["G1 - Listar obras ", 50, 0, 0.0, 22.700000000000003, 17, 34, 22.0, 29.0, 31.799999999999983, 34.0, 5.499945000549994, 8.486243262567376, 4.839307075679244], "isController": false}, {"data": ["G3 - Página inicial -3", 600, 0, 0.0, 172.72000000000008, 53, 411, 164.5, 360.79999999999995, 374.94999999999993, 399.0, 91.99632014719411, 4181.588966910073, 46.22276046458141], "isController": false}, {"data": ["G1 - Login", 10, 0, 0.0, 76.0, 69, 89, 75.0, 88.7, 89.0, 89.0, 1.2386968908708038, 1.7915137650191997, 0.2939485785953177], "isController": false}, {"data": ["G3 - Página inicial -4", 300, 0, 0.0, 59.9833333333333, 53, 117, 60.0, 65.0, 67.94999999999999, 77.99000000000001, 48.20825968182549, 47.99687776193154, 8.00332436124056], "isController": false}, {"data": ["G3 - Página inicial -1", 600, 0, 0.0, 51.19333333333335, 1, 227, 28.5, 177.0, 185.0, 196.98000000000002, 94.05862987929142, 523.5232305220254, 14.007754938078069], "isController": false}, {"data": ["G3 - Página inicial -2", 600, 0, 0.0, 41.596666666666714, 3, 472, 54.0, 63.89999999999998, 66.0, 165.1100000000008, 93.19664492078284, 21099.665802656105, 14.470963420316869], "isController": false}, {"data": ["G2 - Listar obras ", 250, 0, 0.0, 15.832000000000003, 11, 36, 15.0, 21.0, 23.0, 29.49000000000001, 9.75533616888438, 15.05217885433332, 8.583552625160964], "isController": false}, {"data": ["G3 - Página inicial -0", 600, 0, 0.0, 2.5683333333333302, 1, 48, 2.0, 3.0, 4.0, 6.0, 94.99683343888537, 4008.6993844996837, 12.106530042748576], "isController": false}, {"data": ["G2 - Página inicial -4", 250, 0, 0.0, 58.951999999999984, 53, 82, 59.0, 63.0, 65.0, 75.98000000000002, 9.711755108383187, 9.683492383556056, 1.6123030941651775], "isController": false}, {"data": ["G2 - Login", 50, 0, 0.0, 69.34, 64, 86, 68.0, 74.9, 79.44999999999999, 86.0, 2.0344224274728404, 2.9423629053586686, 0.48277797839443376], "isController": false}, {"data": ["G1 - Página inicial ", 50, 0, 0.0, 308.67999999999995, 240, 1285, 263.5, 410.9, 446.6999999999999, 1285.0, 4.783773440489858, 2635.7845126829793, 16.98613303673938], "isController": false}, {"data": ["G1 - Página inicial -0", 100, 0, 0.0, 3.3699999999999997, 1, 43, 3.0, 4.0, 5.0, 42.62999999999981, 9.788566953797964, 413.06031898492563, 6.982957187255287], "isController": false}, {"data": ["G2 - Página inicial -1", 500, 0, 0.0, 42.68800000000002, 1, 207, 29.0, 155.1000000000027, 179.79999999999995, 189.98000000000002, 19.30800123571208, 107.476367308175, 8.53210015542941], "isController": false}, {"data": ["G2 - Página inicial -0", 500, 0, 0.0, 2.447999999999999, 1, 5, 2.0, 3.0, 4.0, 4.990000000000009, 19.34909639719825, 816.4978558782555, 13.803237224759103], "isController": false}, {"data": ["G2 - Página inicial -3", 500, 0, 0.0, 163.0439999999998, 53, 400, 148.0, 331.7000000000001, 362.0, 391.93000000000006, 19.205654144580162, 872.996835268303, 15.276372364023969], "isController": false}, {"data": ["G3 - Login", 100, 100, 100.0, 7.110000000000001, 5, 31, 6.0, 9.0, 10.0, 30.809999999999903, 20.21018593371059, 14.48442710438561, 4.420978172999191], "isController": false}, {"data": ["G2 - Página inicial -2", 500, 0, 0.0, 36.30000000000001, 4, 190, 53.0, 63.0, 65.0, 72.0, 19.264853201818603, 4361.562840145064, 8.635319941049548], "isController": false}]}, function(index, item){
        switch(index){
            // Errors pct
            case 3:
                item = item.toFixed(2) + '%';
                break;
            // Mean
            case 4:
            // Mean
            case 7:
            // Median
            case 8:
            // Percentile 1
            case 9:
            // Percentile 2
            case 10:
            // Percentile 3
            case 11:
            // Throughput
            case 12:
            // Kbytes/s
            case 13:
            // Sent Kbytes/s
                item = item.toFixed(2);
                break;
        }
        return item;
    }, [[0, 0]], 0, summaryTableHeader);

    // Create error table
    createTable($("#errorsTable"), {"supportsControllersDiscrimination": false, "titles": ["Type of error", "Number of errors", "% in errors", "% in all samples"], "items": [{"data": ["500", 100, 25.0, 1.4792899408284024], "isController": false}, {"data": ["403", 300, 75.0, 4.437869822485207], "isController": false}]}, function(index, item){
        switch(index){
            case 2:
            case 3:
                item = item.toFixed(2) + '%';
                break;
        }
        return item;
    }, [[1, 1]]);

        // Create top5 errors by sampler
    createTable($("#top5ErrorsBySamplerTable"), {"supportsControllersDiscrimination": false, "overall": {"data": ["Total", 6760, 400, "403", 300, "500", 100, "", "", "", "", "", ""], "isController": false}, "titles": ["Sample", "#Samples", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors"], "items": [{"data": ["G3 - Listar obras ", 300, 300, "403", 300, "", "", "", "", "", "", "", ""], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": ["G3 - Login", 100, 100, "500", 100, "", "", "", "", "", "", "", ""], "isController": false}, {"data": [], "isController": false}]}, function(index, item){
        return item;
    }, [[0, 0]], 0);

});
