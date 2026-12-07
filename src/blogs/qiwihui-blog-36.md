---
title: "基于机器学习的垃圾短信过滤应用"
date: 2018-09-10
updated: 2018-09-10
category: "技术"
tags:
  - "机器学习"
  - "iOS"
issue: 36
description: "基于机器学习的垃圾短信过滤 1. Scikit-Learn 短信过滤模型训练， - 模型，SVM - 判断是不是垃圾短信 - 判断短信类型 - 数据，wandouqiang/RubbishMessage - 训练 - 评估 2. iOS CoreML介绍 3. 使用 coremltools 将 Scik..."
---
基于机器学习的垃圾短信过滤

1. Scikit-Learn 短信过滤模型训练，

    - 模型，SVM
        - 判断是不是垃圾短信
        - 判断短信类型
    - 数据，[wandouqiang/RubbishMessage](https://github.com/wandouqiang/RubbishMessage)
    - 训练
    - 评估

2. iOS CoreML介绍
3. 使用 coremltools 将 Scikit-Learn 的模型转为 CoreML 的 mlmodel
4. iOS App功能实现，界面编写

    - 导入模型并使用
    - 界面UI
    - 自定义黑白名单：号码，关键词
    - 提交辅助样本

5. 调试
6. App发布
7. 优化模型大小，App大小及性能

[View on GitHub](https://github.com/qiwihui/blog/issues/36)
